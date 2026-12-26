import Capacitor
import UIKit
import WebKit

/// Finds the page in the app for an address. ChairQueue has a page for each screen (not one page
/// that changes), so "/account/" is account/index.html; a shop added since this copy of the app was
/// made has no page of its own and uses the stand-in one, which reads the shop from the address.
struct PageRouter: Router {
    var basePath: String = ""

    func route(for path: String) -> String {
        guard URL(fileURLWithPath: path).pathExtension.isEmpty else { return basePath + path }
        let parts = path.split(separator: "/").map(String.init)
        // Never step outside the app's own pages.
        guard !parts.contains("..") else { return basePath + "/index.html" }
        let page = parts.isEmpty ? "/index.html" : "/" + parts.joined(separator: "/") + "/index.html"
        if FileManager.default.fileExists(atPath: basePath + page) { return basePath + page }
        if let kind = parts.first, parts.count == 2, kind == "queue" || kind == "try" { return basePath + "/\(kind)/any-shop/index.html" }
        return basePath + "/index.html"
    }
}

class AppController: CAPBridgeViewController {
    override func router() -> Router { PageRouter() }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CQNativePlugin())
        // Swipe from the edge to go back, as in every iPhone app.
        webView?.allowsBackForwardNavigationGestures = true
    }

    // Every screen has a white bar at the top, so the clock and battery are dark.
    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }
}
