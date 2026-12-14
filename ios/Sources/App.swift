// SPDX-License-Identifier: MIT
import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = EditorController()
        self.window = window
        window.makeKeyAndVisible()
        return true
    }
}

final class EditorController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler {
    private var web: WKWebView!
    private lazy var radio = RadioBluetooth { [weak self] message in self?.send(message) }
    private var language = Locale.preferredLanguages.first?.hasPrefix("es") == true ? "es" : "en"
    private var sharing = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        let controller = config.userContentController
        guard let scriptURL = Bundle.main.url(forResource: "native-bluetooth", withExtension: "js"),
              let script = try? String(contentsOf: scriptURL, encoding: .utf8) else {
            let label = UILabel(); label.text = "Missing bundled editor resources."
            label.textAlignment = .center; view.addSubview(label); label.frame = view.bounds; return
        }
        controller.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        controller.add(self, name: "radioMobile")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = false
        let title = UILabel()
        title.text = "DM32 CPS"; title.font = .preferredFont(forTextStyle: .headline)
        let languages = UISegmentedControl(items: ["ES", "EN"])
        languages.selectedSegmentIndex = language == "es" ? 0 : 1
        languages.addTarget(self, action: #selector(changeLanguage(_:)), for: .valueChanged)
        let bar = UIStackView(arrangedSubviews: [title, languages])
        bar.alignment = .center; bar.distribution = .equalSpacing
        bar.translatesAutoresizingMaskIntoConstraints = false
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(bar); view.addSubview(web)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: safe.topAnchor, constant: 6),
            bar.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 16),
            bar.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -16),
            bar.heightAnchor.constraint(equalToConstant: 38),
            web.topAnchor.constraint(equalTo: bar.bottomAnchor, constant: 6),
            web.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: safe.bottomAnchor)
        ])
        NotificationCenter.default.addObserver(self, selector: #selector(background), name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(foreground), name: UIApplication.didBecomeActiveNotification, object: nil)
        UIApplication.shared.isIdleTimerDisabled = true
        loadEditor()
    }

    private func loadEditor() {
        guard let url = Bundle.main.url(forResource: "codeplug-editor-\(language)", withExtension: "html") else { return }
        web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }
    @objc private func changeLanguage(_ sender: UISegmentedControl) {
        let desired = sender.selectedSegmentIndex == 0 ? "es" : "en"
        guard desired != language else { return }
        sender.selectedSegmentIndex = language == "es" ? 0 : 1
        let alert = UIAlertController(title: "DM32 CPS", message: language == "es" ?
            "Cambiar idioma desconecta el radio y recarga el editor. Guarda primero tu trabajo." :
            "Changing language disconnects the radio and reloads the editor. Save your work first.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: language == "es" ? "Cancelar" : "Cancel", style: .cancel))
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak self, weak sender] _ in
            guard let self = self else { return }
            self.radio.stop(); self.language = desired
            sender?.selectedSegmentIndex = desired == "es" ? 0 : 1
            self.loadEditor()
        })
        present(alert, animated: true)
    }
    @objc private func background() { radio.stop(); UIApplication.shared.isIdleTimerDisabled = false }
    @objc private func foreground() { UIApplication.shared.isIdleTimerDisabled = true }

    private func trusted(_ url: URL?) -> Bool {
        guard let url = url, url.isFileURL,
              let expected = Bundle.main.url(forResource: "codeplug-editor-\(language)", withExtension: "html") else { return false }
        return url.standardizedFileURL.path == expected.standardizedFileURL.path
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = navigationAction.request.url
        if trusted(url) { decisionHandler(.allow); return }
        decisionHandler(.cancel)
        if navigationAction.navigationType == .linkActivated, let url = url, ["http", "https"].contains(url.scheme ?? "") {
            UIApplication.shared.open(url)
        }
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "radioMobile", message.frameInfo.isMainFrame,
              trusted(message.frameInfo.request.url),
              let payload = message.body as? [String: Any] else { return }
        if payload["op"] as? String == "export" { exportFile(payload) }
        else { radio.handle(payload) }
    }
    private func send(_ message: [String: Any]) {
        guard let web = web,
              let data = try? JSONSerialization.data(withJSONObject: message, options: [.fragmentsAllowed]),
              let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.__radioMobile?.receive(\(json))", completionHandler: nil)
    }
    private func exportFile(_ message: [String: Any]) {
        guard let id = message["id"] as? Int else { return }
        guard !sharing, let encoded = message["data"] as? String, encoded.count < 46_000_000,
              let bytes = Data(base64Encoded: encoded), bytes.count <= 32 * 1024 * 1024 else {
            send(["id": id, "error": "Cannot export this file."]); return
        }
        let raw = message["name"] as? String ?? "codeplug.bin"
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "._- "))
        var name = String(raw.unicodeScalars.map { allowed.contains($0) ? Character(String($0)) : "_" }.prefix(180))
        if name.isEmpty || name == "." || name == ".." { name = "codeplug.bin" }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let file = folder.appendingPathComponent(name)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try bytes.write(to: file, options: [.atomic, .completeFileProtection])
            sharing = true
            let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            share.popoverPresentationController?.sourceView = view
            share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.safeAreaInsets.top + 40, width: 1, height: 1)
            share.completionWithItemsHandler = { [weak self] _, completed, _, error in
                try? FileManager.default.removeItem(at: folder)
                self?.sharing = false
                if let error = error { self?.send(["id": id, "error": error.localizedDescription]) }
                else if completed { self?.send(["id": id, "result": NSNull()]) }
                else { self?.send(["id": id, "error": "Export cancelled."]) }
            }
            present(share, animated: true)
        } catch {
            try? FileManager.default.removeItem(at: folder)
            send(["id": id, "error": error.localizedDescription])
        }
    }
}
