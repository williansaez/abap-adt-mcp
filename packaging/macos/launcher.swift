// The macOS application: a window of its own for the console, so the Dock shows this app and not a browser.
// It starts the installed executable as `ui --native`, which prints the address of the console instead of
// opening a browser, and shows that address in a web view. Closing the window keeps the app in the menu
// bar (Open console, Quit); Quit ends the app and the console.
import Cocoa
import WebKit
import UserNotifications

let pt = (Locale.preferredLanguages.first ?? "").hasPrefix("pt")
func tr(_ en: String, _ ptText: String) -> String { pt ? ptText : en }

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, UNUserNotificationCenterDelegate {
  var window: NSWindow!
  var status: NSStatusItem!
  var web: WKWebView!
  var server: Process?

  func applicationDidFinishLaunching(_ note: Notification) {
    menu()
    offerMoveToApplications()
    // macOS asks once whether this application may show notifications.
    UNUserNotificationCenter.current().delegate = self
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    web = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
    web.navigationDelegate = self
    web.uiDelegate = self
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 860),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = "ABAP ADT MCP"
    window.minSize = NSSize(width: 1024, height: 600)
    window.contentView = web
    window.center()
    window.setFrameAutosaveName("console")
    window.delegate = self
    window.isReleasedWhenClosed = false
    tray()
    // --background: started with the computer. Only the menu bar item shows until the console is opened.
    if background { NSApp.setActivationPolicy(.accessory) } else { showConsole() }
    // A second start of the application ends itself and asks this one for the window.
    DistributedNotificationCenter.default().addObserver(forName: showConsoleNote, object: nil, queue: .main) { [weak self] _ in self?.showConsole() }
    start()
  }

  // The menu bar item: the app stays there when the window is closed.
  func tray() {
    status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    let image = NSImage(size: NSSize(width: 18, height: 18), flipped: false) { _ in
      // Three stacked layers, the shape of the app icon, as a template image.
      for (i, y) in [11.5, 8.0, 4.5].enumerated() {
        let p = NSBezierPath()
        p.move(to: NSPoint(x: 9, y: y + 3.5)); p.line(to: NSPoint(x: 15.5, y: y)); p.line(to: NSPoint(x: 9, y: y - 3.5)); p.line(to: NSPoint(x: 2.5, y: y))
        p.close()
        p.lineWidth = 1.4
        p.lineJoinStyle = .round
        if i == 0 { NSColor.black.setStroke(); p.stroke() } else {
          // lower layers: only the part below the layer above
          NSGraphicsContext.saveGraphicsState()
          NSBezierPath(rect: NSRect(x: 0, y: 0, width: 18, height: y - 0.6)).addClip()
          NSColor.black.setStroke(); p.stroke()
          NSGraphicsContext.restoreGraphicsState()
        }
      }
      return true
    }
    image.isTemplate = true
    status.button?.image = image
    status.button?.toolTip = "ABAP ADT MCP"
    let m = NSMenu()
    m.addItem(withTitle: tr("Open console", "Abrir console"), action: #selector(showConsole), keyEquivalent: "").target = self
    m.addItem(.separator())
    m.addItem(withTitle: tr("Quit ABAP ADT MCP", "Encerrar ABAP ADT MCP"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    status.menu = m
  }

  @objc func showConsole() {
    NSApp.setActivationPolicy(.regular)
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  // Closing the window hides it and takes the app out of the Dock; the console keeps running.
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    window.orderOut(nil)
    NSApp.setActivationPolicy(.accessory)
    return false
  }
  func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool { showConsole(); return false }

  func start() {
    // The downloaded application carries the server inside it; the one the installer creates uses the copy in the user's folder.
    let inside = Bundle.main.resourceURL?.appendingPathComponent("abap-adt-mcp")
    let exe = inside.flatMap { FileManager.default.isExecutableFile(atPath: $0.path) ? $0 : nil }
      ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".abap-adt-mcp/bin/abap-adt-mcp")
    let p = Process(), out = Pipe()
    p.executableURL = exe
    // --app: where this application is, so "start with the computer" starts the one the user runs.
    p.arguments = ["ui", "--native", "--app", Bundle.main.executablePath ?? ""]
    p.standardOutput = out
    p.standardInput = Pipe() // the server leaves when this end closes, so it never outlives the app
    p.terminationHandler = { [weak self] _ in DispatchQueue.main.async { if self?.web.url == nil { self?.fail("The console could not start.") } } }
    do { try p.run() } catch { return fail("The console program is missing: \(exe.path)") }
    server = p
    // The server prints the address of the console once, and later a line for each thing to tell the user.
    var seen = "", loaded = false
    out.fileHandleForReading.readabilityHandler = { [weak self] h in
      let data = h.availableData
      if data.isEmpty { h.readabilityHandler = nil; return } // the server ended
      seen += String(data: data, encoding: .utf8) ?? ""
      while let end = seen.firstIndex(of: "\n") {
        let line = String(seen[..<end])
        seen = String(seen[seen.index(after: end)...])
        if !loaded, line.hasPrefix("http://127.0.0.1:"), let url = URL(string: line) {
          loaded = true
          DispatchQueue.main.async { self?.web.load(URLRequest(url: url)) }
        } else if line == "notify:trace-idle" {
          self?.notify(tr("Recording of requests to SAP was turned off after 10 minutes without use.",
                          "A gravação das requisições ao SAP foi desligada após 10 minutos sem uso."))
        }
      }
    }
  }

  func notify(_ text: String) {
    let content = UNMutableNotificationContent()
    content.title = "ABAP ADT MCP"
    content.body = text
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
  }
  // Shown with the application in front too: the Trace tab may not be the one on screen.
  func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner]) }

  func fail(_ text: String) {
    let a = NSAlert()
    a.messageText = "ABAP ADT MCP"
    a.informativeText = text
    a.runModal()
    NSApp.terminate(nil)
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { false }
  func applicationWillTerminate(_ note: Notification) { if server?.isRunning == true { server?.terminate() } }

  // The console stays in the window; every other address opens in the user's browser.
  func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    if action.shouldPerformDownload { return decisionHandler(.download) }
    guard let url = action.request.url, let scheme = url.scheme else { return decisionHandler(.cancel) }
    if scheme == "blob" || scheme == "about" || url.host == "127.0.0.1" { return decisionHandler(.allow) }
    if scheme == "https" || scheme == "http" { NSWorkspace.shared.open(url) }
    decisionHandler(.cancel)
  }
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url, url.scheme == "https" || url.scheme == "http" { NSWorkspace.shared.open(url) }
    return nil
  }

  // "Export for support" is a download: it goes to the Downloads folder and is shown in the Finder.
  func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
  func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
  var saved: URL?
  func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String, completionHandler: @escaping (URL?) -> Void) {
    let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
    var to = dir.appendingPathComponent(name), n = 1
    while FileManager.default.fileExists(atPath: to.path) { to = dir.appendingPathComponent("\(n)-\(name)"); n += 1 }
    saved = to
    completionHandler(to)
  }
  func downloadDidFinish(_ d: WKDownload) { if let f = saved { NSWorkspace.shared.activateFileViewerSelecting([f]) } }

  // Without an Edit menu the web view gets no copy, paste or select-all shortcuts.
  func menu() {
    let bar = NSMenu()
    let app = NSMenu()
    app.addItem(withTitle: tr("Hide ABAP ADT MCP", "Ocultar ABAP ADT MCP"), action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
    app.addItem(.separator())
    app.addItem(withTitle: tr("Quit ABAP ADT MCP", "Encerrar ABAP ADT MCP"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    let edit = NSMenu(title: "Edit")
    edit.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
    edit.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
    edit.addItem(.separator())
    edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
    edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    let win = NSMenu(title: "Window")
    win.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
    win.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
    for m in [app, edit, win] { let item = NSMenuItem(); item.submenu = m; bar.addItem(item) }
    NSApp.mainMenu = bar
    NSApp.windowsMenu = win
  }
}

// One instance per user, however it was started (shortcut, the tools' bridge, start with the computer, a second
// copy of the application). A later one asks the first to show its window and leaves; the earlier one stays.
let showConsoleNote = Notification.Name("io.github.williansaez.abap-adt-mcp.show-console")
let background = CommandLine.arguments.contains("--background")
let mine = NSRunningApplication.current
let earlier = NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "").contains { other in
  guard other.processIdentifier != mine.processIdentifier, !other.isTerminated else { return false }
  let a = other.launchDate ?? .distantPast, b = mine.launchDate ?? .distantFuture
  return a < b || (a == b && other.processIdentifier < mine.processIdentifier)
}
// Two starts in the same instant can both miss each other in that list: a file lock held for the life of the
// process settles it.
let lockFolder = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".abap-adt-mcp")
try? FileManager.default.createDirectory(at: lockFolder, withIntermediateDirectories: true)
let lockFd = open(lockFolder.appendingPathComponent("app.lock").path, O_CREAT | O_RDWR | O_CLOEXEC, 0o600)
let alone = lockFd >= 0 && flock(lockFd, LOCK_EX | LOCK_NB) == 0
if earlier || !alone {
  if !background { DistributedNotificationCenter.default().postNotificationName(showConsoleNote, object: nil, userInfo: nil, deliverImmediately: true) }
  exit(0)
}

// Opened from Downloads or a disk image, the application offers to move itself to Applications and to open
// again from there, so shortcuts, start with the computer and the tools point at a place that stays.
// From a place that goes away (a disk image, or the private read-only copy macOS makes of a download) it does
// not run at all: the tools would keep an address that vanishes, and a server left there hangs on eject.
func offerMoveToApplications() {
  let here = Bundle.main.bundleURL
  let home = FileManager.default.homeDirectoryForCurrentUser.path
  let inPlace = here.path.hasPrefix("/Applications/") || here.path.hasPrefix(home + "/Applications/")
  if background || inPlace || here.pathExtension != "app" { return }
  let mustMove = (try? here.resourceValues(forKeys: [.volumeIsReadOnlyKey]))?.volumeIsReadOnly == true
  if !mustMove && UserDefaults.standard.bool(forKey: "moveDeclined") { return }
  let alert = NSAlert()
  alert.messageText = tr("Move to the Applications folder?", "Mover para a pasta Aplicativos?")
  alert.informativeText = mustMove
    ? tr("ABAP ADT MCP cannot run from the disk it came in. It moves to the Applications folder and opens again.",
         "O ABAP ADT MCP não roda de dentro do disco em que veio. Ele é movido para a pasta Aplicativos e abre de novo.")
    : tr("ABAP ADT MCP works best from the Applications folder. It moves there and opens again.",
         "O ABAP ADT MCP funciona melhor na pasta Aplicativos. Ele é movido para lá e abre de novo.")
  alert.addButton(withTitle: tr("Move", "Mover"))
  alert.addButton(withTitle: mustMove ? tr("Quit", "Encerrar") : tr("Not now", "Agora não"))
  if !mustMove {
    // "Not now" holds for this opening only: the question stops for good only when the user ticks the box.
    alert.showsSuppressionButton = true
    alert.suppressionButton?.title = tr("Do not ask again", "Não perguntar de novo")
  }
  NSApp.activate(ignoringOtherApps: true)
  if alert.runModal() != .alertFirstButtonReturn {
    if mustMove { exit(0) }
    if alert.suppressionButton?.state == .on { UserDefaults.standard.set(true, forKey: "moveDeclined") }
    return
  }
  let fm = FileManager.default
  let name = here.lastPathComponent
  // /Applications when this user may write there, else the user's own Applications folder.
  let folder = fm.isWritableFile(atPath: "/Applications") ? URL(fileURLWithPath: "/Applications") : URL(fileURLWithPath: home + "/Applications")
  let target = folder.appendingPathComponent(name)
  var moved = false
  while !moved {
    do {
      try fm.createDirectory(at: folder, withIntermediateDirectories: true)
      if fm.fileExists(atPath: target.path) { try fm.removeItem(at: target) }
      try fm.copyItem(at: here, to: target)
      moved = true
    } catch {
      // Replacing the installed copy is "changing another application" to macOS, which refuses it until the
      // user allows this one under App Management. macOS only posts a notification, so the way there is shown here.
      let ns = error as NSError
      let denied = fm.fileExists(atPath: target.path)
        && (ns.code == NSFileWriteNoPermissionError || (ns.userInfo[NSUnderlyingErrorKey] as? NSError)?.code == Int(EPERM))
      let failed = NSAlert()
      failed.messageText = denied
        ? tr("macOS did not let the installed version be replaced.", "O macOS não deixou substituir a versão instalada.")
        : tr("The application could not be moved.", "Não foi possível mover o aplicativo.")
      failed.informativeText = denied
        ? tr("In System Settings, Privacy & Security, App Management, turn on ABAP ADT MCP. Then try again.",
             "Em Ajustes do Sistema, Privacidade e Segurança, Gerenciamento de Apps, ligue o ABAP ADT MCP. Depois tente de novo.")
        : error.localizedDescription
      if denied { failed.addButton(withTitle: tr("Open Settings", "Abrir Ajustes")) }
      failed.addButton(withTitle: tr("Try again", "Tentar de novo"))
      failed.addButton(withTitle: mustMove ? tr("Quit", "Encerrar") : tr("Not now", "Agora não"))
      let answer = failed.runModal()
      if denied && answer == .alertFirstButtonReturn {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AppBundles")!)
      } else if answer != (denied ? .alertSecondButtonReturn : .alertFirstButtonReturn) {
        if mustMove { exit(0) }
        return
      }
    }
  }
  // A copy opened from Downloads runs from a private, read-only place: only a copy that is where it says it is goes to the Trash.
  if !here.path.contains("/AppTranslocation/") { try? fm.trashItem(at: here, resultingItemURL: nil) }
  // This instance has to be gone before the other one starts, or the other one would yield to it.
  let reopen = Process()
  reopen.executableURL = URL(fileURLWithPath: "/bin/sh")
  reopen.arguments = ["-c", "sleep 1; /usr/bin/open \"$0\"", target.path]
  try? reopen.run()
  exit(0)
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
