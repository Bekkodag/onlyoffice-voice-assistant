// Ovoz yordamchisi: mikrofondan yozadi, shu Mac'dagi whisper-server bilan matnga aylantiradi
// va natijani faqat 127.0.0.1 orqali, ulanish kodi bilan ONLYOFFICE paneliga beradi.
import AppKit
import AVFoundation
import Network
import ServiceManagement

let apiPort: UInt16 = 47820
let enginePort: UInt16 = 47821
let maxSeconds = 15.0 * 60
let sampleRate = 16000.0
let silenceLevel: Float = 0.003

// MARK: - Sozlama

struct Config: Codable {
    var token: String
    var serverPath: String
    var modelPath: String

    static let folder = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Application Support/OvozYordamchi", isDirectory: true)
    static let file = folder.appendingPathComponent("config.json")

    static func load() -> Config {
        if let data = try? Data(contentsOf: file), let c = try? JSONDecoder().decode(Config.self, from: data), c.token.count >= 32 {
            return c
        }
        var bytes = [UInt8](repeating: 0, count: 24)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { fatalError("random") }
        let c = Config(token: bytes.map { String(format: "%02x", $0) }.joined(),
                       serverPath: "/opt/homebrew/bin/whisper-server",
                       modelPath: folder.appendingPathComponent("model.bin").path)
        c.save()
        return c
    }

    func save() {
        let fm = FileManager.default
        try? fm.createDirectory(at: Config.folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted, .withoutEscapingSlashes]
        guard let data = try? enc.encode(self) else { return }
        fm.createFile(atPath: Config.file.path, contents: data, attributes: [.posixPermissions: 0o600])
    }
}

struct Failure: Error {
    let code: String
    init(_ code: String) { self.code = code }
}

// MARK: - Yozish

final class Recorder {
    private var engine: AVAudioEngine?
    private let lock = NSLock()
    private var samples: [Float] = []
    private var level: Float = 0
    private var peak: Float = 0

    var isRecording: Bool { engine != nil }

    var progress: (seconds: Double, level: Float) {
        lock.lock(); defer { lock.unlock() }
        return (Double(samples.count) / sampleRate, level)
    }

    func start() throws {
        let engine = AVAudioEngine()
        let input = engine.inputNode
        let from = input.outputFormat(forBus: 0)
        guard from.sampleRate > 0, from.channelCount > 0,
              let to = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: sampleRate, channels: 1, interleaved: false),
              let converter = AVAudioConverter(from: from, to: to) else { throw Failure("no_input") }
        lock.lock(); samples = []; level = 0; peak = 0; lock.unlock()

        input.installTap(onBus: 0, bufferSize: 4096, format: from) { [weak self] buffer, _ in
            let capacity = AVAudioFrameCount(Double(buffer.frameLength) * sampleRate / from.sampleRate) + 64
            guard let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: capacity) else { return }
            var given = false
            var error: NSError?
            converter.convert(to: out, error: &error) { _, status in
                if given { status.pointee = .noDataNow; return nil }
                given = true
                status.pointee = .haveData
                return buffer
            }
            guard error == nil, let data = out.floatChannelData, out.frameLength > 0 else { return }
            self?.append(UnsafeBufferPointer(start: data[0], count: Int(out.frameLength)))
        }
        engine.prepare()
        do { try engine.start() } catch {
            input.removeTap(onBus: 0)
            throw Failure("no_input")
        }
        self.engine = engine
    }

    private func append(_ chunk: UnsafeBufferPointer<Float>) {
        let rms = (chunk.reduce(Float(0)) { $0 + $1 * $1 } / Float(chunk.count)).squareRoot()
        lock.lock(); defer { lock.unlock() }
        level = rms
        peak = max(peak, rms)
        if Double(samples.count) < maxSeconds * sampleRate { samples.append(contentsOf: chunk) }
    }

    func stop() -> (samples: [Float], peak: Float) {
        engine?.inputNode.removeTap(onBus: 0)
        engine?.stop()
        engine = nil
        lock.lock(); defer { lock.unlock() }
        let result = (samples, peak)
        samples = []
        level = 0
        return result
    }
}

func wav(_ samples: [Float]) -> Data {
    var d = Data(capacity: 44 + samples.count * 2)
    func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    let bytes = UInt32(samples.count * 2)
    d.append(contentsOf: Array("RIFF".utf8)); u32(36 + bytes); d.append(contentsOf: Array("WAVEfmt ".utf8))
    u32(16); u16(1); u16(1); u32(UInt32(sampleRate)); u32(UInt32(sampleRate) * 2); u16(2); u16(16)
    d.append(contentsOf: Array("data".utf8)); u32(bytes)
    for s in samples { u16(UInt16(bitPattern: Int16(max(-1, min(1, s)) * 32767))) }
    return d
}

/// Uzun yozuvni eng jim joylaridan 25 soniyagacha bo'laklarga ajratadi.
/// Whisper 30 soniyalik oyna bilan ishlaydi va oyna chegarasida gaplarni tushirib qoldirishi mumkin.
func splitAtPauses(_ samples: [Float]) -> [[Float]] {
    let frame = Int(sampleRate * 0.03), window = 10
    let shortest = Int(sampleRate * 10) / frame, longest = Int(sampleRate * 25) / frame
    let energy = stride(from: 0, to: samples.count - frame + 1, by: frame).map { i in
        samples[i..<i + frame].reduce(Float(0)) { $0 + $1 * $1 }
    }
    var chunks: [[Float]] = []
    var start = 0
    while energy.count - start > longest {
        var best = start + longest - window, quietest = Float.infinity
        for i in (start + shortest)...(start + longest - window) {
            let e = energy[i..<i + window].reduce(0, +)
            if e <= quietest { quietest = e; best = i }
        }
        let cut = best + window / 2
        chunks.append(Array(samples[start * frame..<cut * frame]))
        start = cut
    }
    chunks.append(Array(samples[(start * frame)...]))
    return chunks
}

func loudest(_ samples: [Float]) -> Float {
    let step = 1600
    return stride(from: 0, to: samples.count, by: step).map { i in
        let part = samples[i..<min(i + step, samples.count)]
        return (part.reduce(Float(0)) { $0 + $1 * $1 } / Float(part.count)).squareRoot()
    }.max() ?? 0
}

// MARK: - Nutq modeli

final class Engine {
    private var process: Process?
    private(set) var state = "loading"
    private let config: Config
    var onChange: () -> Void = {}

    init(config: Config) { self.config = config }

    func start() {
        let fm = FileManager.default
        guard fm.isExecutableFile(atPath: config.serverPath), fm.fileExists(atPath: config.modelPath) else { set("failed"); return }
        let p = Process()
        p.executableURL = URL(fileURLWithPath: config.serverPath)
        p.arguments = ["-m", config.modelPath, "-l", "uz", "--host", "127.0.0.1", "--port", String(enginePort)]
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        p.terminationHandler = { [weak self] _ in DispatchQueue.main.async { self?.set("failed") } }
        do { try p.run() } catch { set("failed"); return }
        process = p
        waitReady(triesLeft: 120)
    }

    func stop() {
        process?.terminationHandler = nil
        process?.terminate()
        process = nil
    }

    private func set(_ s: String) { state = s; onChange() }

    private func waitReady(triesLeft: Int) {
        guard state == "loading" else { return }
        guard triesLeft > 0 else { stop(); set("failed"); return }
        URLSession.shared.dataTask(with: URL(string: "http://127.0.0.1:\(enginePort)/")!) { [weak self] _, response, _ in
            DispatchQueue.main.async {
                guard let self, self.state == "loading" else { return }
                if (response as? HTTPURLResponse)?.statusCode == 200 { self.set("ready"); return }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.waitReady(triesLeft: triesLeft - 1) }
            }
        }.resume()
    }

    static func transcribe(_ samples: [Float], done: @escaping (Result<String, Failure>) -> Void) {
        // Jim bo'lakda whisper matn to'qib chiqaradi.
        let chunks = splitAtPauses(samples).filter { loudest($0) > silenceLevel }
        func next(_ index: Int, _ texts: [String]) {
            guard index < chunks.count else { done(.success(texts.filter { !$0.isEmpty }.joined(separator: " "))); return }
            send(wav(chunks[index])) { result in
                switch result {
                case .success(let text): next(index + 1, texts + [text])
                case .failure: done(result)
                }
            }
        }
        next(0, [])
    }

    private static func send(_ audio: Data, done: @escaping (Result<String, Failure>) -> Void) {
        let boundary = "ovoz-" + UUID().uuidString
        var body = Data()
        func field(_ name: String, _ value: String) {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
        }
        field("response_format", "json")
        field("temperature", "0.0")
        // rubaiSTT vaqt belgilari bilan ishlatilsa, matn boshiga ortiqcha "du." qo'shadi.
        field("no_timestamps", "true")
        body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a.wav\"\r\nContent-Type: audio/wav\r\n\r\n".utf8))
        body.append(audio)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))

        var req = URLRequest(url: URL(string: "http://127.0.0.1:\(enginePort)/inference")!, timeoutInterval: 600)
        req.httpMethod = "POST"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        URLSession.shared.uploadTask(with: req, from: body) { data, response, _ in
            var result: Result<String, Failure> = .failure(Failure("engine_failed"))
            if (response as? HTTPURLResponse)?.statusCode == 200, let data,
               let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let text = json["text"] as? String {
                // whisper har bir bo'lakni yangi qatordan boshlaydi
                let joined = text.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }
                    .filter { !$0.isEmpty }.joined(separator: " ")
                result = .success(joined)
            }
            DispatchQueue.main.async { done(result) }
        }.resume()
    }
}

// MARK: - Mahalliy HTTP (faqat 127.0.0.1)

struct Request {
    let method: String
    let path: String
    let token: String?
}

enum Body {
    case json([String: Any])
    case wav(Data)
}

typealias Reply = (Int, Body) -> Void

final class LocalServer {
    private let listener: NWListener
    private let handler: (Request, @escaping Reply) -> Void

    init(port: UInt16, handler: @escaping (Request, @escaping Reply) -> Void) throws {
        let params = NWParameters.tcp
        params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!)
        params.allowLocalEndpointReuse = true
        listener = try NWListener(using: params)
        self.handler = handler
    }

    func start(onFailure: @escaping () -> Void) {
        listener.newConnectionHandler = { [weak self] c in
            c.start(queue: .main)
            self?.receive(c, Data())
        }
        listener.stateUpdateHandler = { if case .failed = $0 { onFailure() } }
        listener.start(queue: .main)
    }

    private func receive(_ c: NWConnection, _ buffer: Data) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, complete, error in
            guard let self else { c.cancel(); return }
            let all = buffer + (data ?? Data())
            if let end = all.range(of: Data("\r\n\r\n".utf8)) {
                self.handle(c, String(decoding: all[..<end.lowerBound], as: UTF8.self))
            } else if complete || error != nil || all.count > 16384 {
                c.cancel()
            } else {
                self.receive(c, all)
            }
        }
    }

    private func handle(_ c: NWConnection, _ head: String) {
        let lines = head.components(separatedBy: "\r\n")
        let first = lines[0].split(separator: " ")
        guard first.count >= 2 else { c.cancel(); return }
        var token: String?
        for line in lines.dropFirst() {
            let parts = line.split(separator: ":", maxSplits: 1)
            if parts.count == 2, parts[0].lowercased() == "x-ovoz-token" { token = parts[1].trimmingCharacters(in: .whitespaces) }
        }
        let request = Request(method: String(first[0]), path: String(first[1]), token: token)
        if request.method == "OPTIONS" { send(c, 204, .json([:])); return }
        handler(request) { [weak self] status, json in self?.send(c, status, json) }
    }

    private func send(_ c: NWConnection, _ status: Int, _ reply: Body) {
        let body: Data, type: String
        switch reply {
        case .json(let j):
            body = status == 204 ? Data() : (try? JSONSerialization.data(withJSONObject: j)) ?? Data()
            type = "application/json; charset=utf-8"
        case .wav(let data):
            body = data
            type = "audio/wav"
        }
        // Istalgan sahifa so'rov yubora oladi, shuning uchun himoya CORS emas, ulanish kodi.
        let head = [
            "HTTP/1.1 \(status) \(status < 300 ? "OK" : "Error")",
            "Content-Type: \(type)",
            "Content-Length: \(body.count)",
            "Access-Control-Allow-Origin: *",
            "Access-Control-Allow-Methods: GET, POST, OPTIONS",
            "Access-Control-Allow-Headers: X-Ovoz-Token",
            "Access-Control-Allow-Private-Network: true",
            "Cache-Control: no-store",
            "Connection: close",
        ].joined(separator: "\r\n") + "\r\n\r\n"
        c.send(content: Data(head.utf8) + body, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in c.cancel() })
    }
}

// MARK: - Dastur

final class App: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let config = Config.load()
    private let recorder = Recorder()
    private lazy var engine = Engine(config: config)
    private var server: LocalServer?
    private var item: NSStatusItem!
    private var transcribing = false
    private var limit: Timer?

    func applicationDidFinishLaunching(_ n: Notification) {
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        let menu = NSMenu()
        menu.delegate = self
        item.menu = menu
        engine.onChange = { [weak self] in self?.refreshIcon() }
        refreshIcon()
        do {
            let s = try LocalServer(port: apiPort) { [weak self] in self?.route($0, $1) }
            s.start { [weak self] in self?.portBusy() }
            server = s
        } catch { portBusy(); return }
        engine.start()
        AVCaptureDevice.requestAccess(for: .audio) { _ in }
    }

    func applicationWillTerminate(_ n: Notification) {
        _ = recorder.stop()
        engine.stop()
    }

    private func portBusy() {
        let alert = NSAlert()
        alert.messageText = "Ovoz yordamchisi ishga tushmadi"
        alert.informativeText = "\(apiPort)-port band. Dastur allaqachon ochiq bo'lishi mumkin: menyu satridagi mikrofon belgisini tekshiring."
        alert.runModal()
        NSApp.terminate(nil)
    }

    private func route(_ r: Request, _ reply: @escaping Reply) {
        guard r.token == config.token else { reply(401, .json(["error": "unauthorized"])); return }
        switch (r.method, r.path) {
        case ("GET", "/status"):
            let p = recorder.progress
            reply(200, .json(["state": transcribing ? "transcribing" : recorder.isRecording ? "recording" : "idle",
                        "engine": engine.state, "seconds": p.seconds, "level": Double(p.level)]))
        case ("POST", "/start"): start(reply)
        case ("POST", "/stop"): finish(reply) { self.transcribe($0, reply) }
        // Panelda serverdagi STT modeli tanlansa, yozuvning o'zi panelga beriladi.
        case ("POST", "/stop-audio"): finish(reply) { reply(200, .wav(wav($0))) }
        case ("POST", "/cancel"):
            endRecording()
            reply(200, .json(["state": "idle"]))
        default: reply(404, .json(["error": "not_found"]))
        }
    }

    private func start(_ reply: @escaping Reply) {
        guard engine.state == "ready" else { reply(503, .json(["error": engine.state == "failed" ? "engine_failed" : "engine_loading"])); return }
        guard !transcribing else { reply(409, .json(["error": "busy"])); return }
        AVCaptureDevice.requestAccess(for: .audio) { granted in
            DispatchQueue.main.async {
                guard granted else { reply(403, .json(["error": "mic_denied"])); return }
                if !self.recorder.isRecording {
                    do { try self.recorder.start() } catch {
                        reply(409, .json(["error": (error as? Failure)?.code ?? "no_input"])); return
                    }
                    // Panel yopilib qolsa ham mikrofon cheksiz ochiq qolmasin.
                    self.limit = Timer.scheduledTimer(withTimeInterval: maxSeconds + 60, repeats: false) { _ in self.endRecording() }
                }
                self.refreshIcon()
                reply(200, .json(["state": "recording"]))
            }
        }
    }

    @discardableResult
    private func endRecording() -> (samples: [Float], peak: Float) {
        limit?.invalidate()
        limit = nil
        let result = recorder.stop()
        refreshIcon()
        return result
    }

    private func finish(_ reply: @escaping Reply, _ use: ([Float]) -> Void) {
        guard recorder.isRecording else { reply(409, .json(["error": "not_recording"])); return }
        let r = endRecording()
        // Whisper jimlikda ham matn to'qib chiqaradi, shuning uchun jim yozuvni unga bermaymiz.
        guard r.samples.count > Int(sampleRate / 2), r.peak > silenceLevel else { reply(422, .json(["error": "silent"])); return }
        use(r.samples)
    }

    private func transcribe(_ samples: [Float], _ reply: @escaping Reply) {
        transcribing = true
        Engine.transcribe(samples) { result in
            self.transcribing = false
            switch result {
            case .success(let text): text.isEmpty ? reply(422, .json(["error": "silent"])) : reply(200, .json(["text": text]))
            case .failure(let f): reply(500, .json(["error": f.code]))
            }
        }
    }

    // MARK: Menyu

    private func refreshIcon() {
        let name = recorder.isRecording ? "mic.fill" : engine.state == "failed" ? "mic.slash" : "mic"
        let image = NSImage(systemSymbolName: name, accessibilityDescription: "Ovoz yordamchisi")
        image?.isTemplate = true
        item.button?.image = image
        item.button?.contentTintColor = recorder.isRecording ? .systemRed : nil
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        let status = recorder.isRecording ? "Yozilmoqda" : ["ready": "Tayyor", "loading": "Nutq modeli yuklanmoqda…"][engine.state] ?? "Nutq modeli ishlamadi"
        menu.addItem(withTitle: status, action: nil, keyEquivalent: "")
        menu.addItem(.separator())
        if recorder.isRecording { add(menu, "Yozishni bekor qilish", #selector(cancelRecording)) }
        add(menu, "Ulanish kodini nusxalash", #selector(copyToken))
        add(menu, "Mac yonganda ochilsin", #selector(toggleLogin)).state = SMAppService.mainApp.status == .enabled ? .on : .off
        menu.addItem(.separator())
        add(menu, "Chiqish", #selector(quit))
    }

    @discardableResult
    private func add(_ menu: NSMenu, _ title: String, _ action: Selector) -> NSMenuItem {
        let i = menu.addItem(withTitle: title, action: action, keyEquivalent: "")
        i.target = self
        return i
    }

    @objc private func cancelRecording() { endRecording() }
    @objc private func quit() { NSApp.terminate(nil) }

    @objc private func copyToken() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(config.token, forType: .string)
    }

    @objc private func toggleLogin() {
        do {
            if SMAppService.mainApp.status == .enabled { try SMAppService.mainApp.unregister() } else { try SMAppService.mainApp.register() }
        } catch { NSAlert(error: error).runModal() }
    }
}

// Sinov uchun: OvozYordamchisi --transcribe fayl.wav (dastur ochiq turganda, 16 kHz mono)
if CommandLine.arguments.count == 3, CommandLine.arguments[1] == "--transcribe" {
    guard let file = try? AVAudioFile(forReading: URL(fileURLWithPath: CommandLine.arguments[2])),
          file.processingFormat.sampleRate == sampleRate, file.processingFormat.channelCount == 1,
          let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)),
          (try? file.read(into: buffer)) != nil, let data = buffer.floatChannelData else {
        FileHandle.standardError.write(Data("Fayl 16 kHz mono WAV bo'lishi kerak\n".utf8))
        exit(2)
    }
    Engine.transcribe(Array(UnsafeBufferPointer(start: data[0], count: Int(buffer.frameLength)))) { result in
        switch result {
        case .success(let text): print(text); exit(0)
        case .failure(let f): FileHandle.standardError.write(Data((f.code + "\n").utf8)); exit(1)
        }
    }
    RunLoop.main.run()
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
