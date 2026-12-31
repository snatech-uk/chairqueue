import ActivityKit
import Capacitor
import CoreLocation
import LocalAuthentication
import PassKit
import UIKit
import UserNotifications

/// ChairQueue's own iPhone features, called from src/lib/native.ts: the tab bar, Face ID for staff,
/// the arrival reminder, the queue place on the lock screen, and Apple Wallet.
@objc(CQNativePlugin)
class CQNativePlugin: CAPPlugin, CAPBridgedPlugin, UITabBarDelegate, NotificationHandlerProtocol {
    let identifier = "CQNativePlugin"
    let jsName = "CQNative"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setTabs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hideTabs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "canUnlock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watchArrival", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopArrival", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "live", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "addPass", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    override func load() {
        bridge?.notificationRouter.localNotificationHandler = self
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardShown), name: UIResponder.keyboardWillShowNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardHidden), name: UIResponder.keyboardWillHideNotification, object: nil)
    }

    // MARK: Tab bar

    private var bar: UITabBar?
    private var names: [String] = []
    private var wantsBar = false
    private var typing = false
    private let icons = [
        "shops": "scissors", "ticket": "ticket", "scan": "qrcode.viewfinder", "loyalty": "star.circle", "more": "ellipsis.circle",
        "queue": "list.number", "chair": "person.crop.square", "team": "person.2", "settings": "slider.horizontal.3",
        "takings": "chart.bar", "prices": "tag", "agreement": "doc.text"
    ]

    @objc func setTabs(_ call: CAPPluginCall) {
        let tabs = call.getArray("tabs", JSObject.self) ?? []
        let selected = call.getString("selected") ?? ""
        DispatchQueue.main.async {
            guard let page = self.bridge?.viewController?.view else { return call.reject("no screen") }
            let bar = self.bar ?? self.makeBar(in: page)
            let ids = tabs.compactMap { $0["id"] as? String }
            if ids != self.names {
                self.names = ids
                bar.setItems(tabs.enumerated().map { at, tab in
                    let item = UITabBarItem(title: tab["label"] as? String, image: UIImage(systemName: self.icons[tab["icon"] as? String ?? ""] ?? "circle"), tag: at)
                    item.accessibilityIdentifier = tab["id"] as? String
                    return item
                }, animated: false)
            }
            bar.selectedItem = ids.firstIndex(of: selected).flatMap { bar.items?[$0] }
            self.wantsBar = true
            self.showBar()
            page.bringSubviewToFront(bar)
            page.layoutIfNeeded()
            call.resolve(["height": max(0, bar.frame.height - page.safeAreaInsets.bottom)])
        }
    }

    @objc func hideTabs(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.wantsBar = false
            self.showBar()
            call.resolve()
        }
    }

    private func makeBar(in page: UIView) -> UITabBar {
        let bar = UITabBar()
        bar.delegate = self
        bar.tintColor = UIColor(red: 215 / 255, green: 38 / 255, blue: 61 / 255, alpha: 1)
        bar.translatesAutoresizingMaskIntoConstraints = false
        page.addSubview(bar)
        NSLayoutConstraint.activate([
            bar.leadingAnchor.constraint(equalTo: page.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: page.trailingAnchor),
            bar.bottomAnchor.constraint(equalTo: page.bottomAnchor),
            bar.topAnchor.constraint(equalTo: page.safeAreaLayoutGuide.bottomAnchor, constant: -49)
        ])
        self.bar = bar
        return bar
    }

    private func showBar() { bar?.isHidden = !wantsBar || typing }
    @objc private func keyboardShown() { typing = true; showBar() }
    @objc private func keyboardHidden() { typing = false; showBar() }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard names.indices.contains(item.tag) else { return }
        notifyListeners("tab", data: ["id": names[item.tag]])
    }

    // MARK: Face ID, Touch ID or passcode

    @objc func canUnlock(_ call: CAPPluginCall) {
        let context = LAContext()
        let available = context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
        _ = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        let kind: String
        switch context.biometryType {
        case .faceID: kind = "Face ID"
        case .touchID: kind = "Touch ID"
        default: kind = "your passcode"
        }
        call.resolve(["available": available, "kind": kind])
    }

    @objc func unlock(_ call: CAPPluginCall) {
        LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: call.getString("reason") ?? "Unlock ChairQueue") { ok, _ in
            call.resolve(["ok": ok])
        }
    }

    // MARK: Arrival reminder

    // The phone itself watches for the shop, only with "While using the app" permission, and shows
    // one reminder. Nothing about where the customer is leaves the phone.
    @objc func watchArrival(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let lat = call.getDouble("lat"), let lng = call.getDouble("lng") else { return call.reject("missing place") }
        let content = UNMutableNotificationContent()
        content.title = call.getString("title") ?? "You’re at the shop"
        content.body = call.getString("body") ?? ""
        content.sound = .default
        content.userInfo = ["url": call.getString("url") ?? "/", "cqArrival": true]
        let radius = max(100, call.getDouble("radius") ?? 150)
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { allowed, _ in
            guard allowed else { return call.resolve(["on": false]) }
            let region = CLCircularRegion(center: CLLocationCoordinate2D(latitude: lat, longitude: lng), radius: radius, identifier: id)
            region.notifyOnEntry = true
            region.notifyOnExit = false
            let request = UNNotificationRequest(identifier: "cq-arrival", content: content, trigger: UNLocationNotificationTrigger(region: region, repeats: false))
            center.add(request) { error in call.resolve(["on": error == nil]) }
        }
    }

    @objc func stopArrival(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["cq-arrival"])
        center.removeDeliveredNotifications(withIdentifiers: ["cq-arrival"])
        call.resolve()
    }

    func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions { [.banner, .sound] }

    func didReceive(response: UNNotificationResponse) {
        guard let url = response.notification.request.content.userInfo["url"] as? String else { return }
        notifyListeners("open", data: ["url": url], retainUntilConsumed: true)
    }

    // MARK: Queue place on the lock screen

    private var watching: Task<Void, Never>?

    @objc func live(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), ActivityAuthorizationInfo().areActivitiesEnabled else { return call.resolve(["on": false]) }
        let state = QueuePlace.ContentState(
            headline: call.getString("headline") ?? "", detail: call.getString("detail") ?? "", ahead: call.getInt("ahead") ?? 0,
            turnAt: call.getDouble("turnAt") ?? 0, leaveAt: call.getDouble("leaveAt") ?? 0, step: call.getInt("step") ?? 1, trip: call.getString("trip") ?? "", stage: call.getString("stage") ?? "waiting"
        )
        let shop = call.getString("shop") ?? "", number = call.getInt("number") ?? 0
        let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(1800))
        Task {
            // One ticket at a time: an activity for another shop or number is over.
            for old in Activity<QueuePlace>.activities where old.attributes.shop != shop || old.attributes.number != number {
                await old.end(nil, dismissalPolicy: .immediate)
            }
            if let now = Activity<QueuePlace>.activities.first {
                await now.update(content)
                self.follow(now)
                return call.resolve(["on": true])
            }
            do {
                let made = try Activity.request(attributes: QueuePlace(shop: shop, number: number), content: content, pushType: .token)
                self.follow(made)
                call.resolve(["on": true])
            } catch {
                call.resolve(["on": false])
            }
        }
    }

    // The address the server sends changes to. The phone may change it at any time.
    @available(iOS 16.2, *)
    private func follow(_ activity: Activity<QueuePlace>) {
        guard watching == nil else { return }
        watching = Task { [weak self] in
            for await token in activity.pushTokenUpdates {
                self?.notifyListeners("liveToken", data: ["token": token.map { String(format: "%02x", $0) }.joined()], retainUntilConsumed: true)
            }
        }
    }

    @objc func endLive(_ call: CAPPluginCall) {
        watching?.cancel()
        watching = nil
        guard #available(iOS 16.2, *) else { return call.resolve() }
        Task {
            for old in Activity<QueuePlace>.activities { await old.end(nil, dismissalPolicy: .immediate) }
            call.resolve()
        }
    }

    // MARK: Apple Wallet

    @objc func addPass(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = Data(base64Encoded: text), let pass = try? PKPass(data: data) else { return call.reject("not a pass") }
        DispatchQueue.main.async {
            guard PKAddPassesViewController.canAddPasses(), let sheet = PKAddPassesViewController(pass: pass) else { return call.resolve(["added": false]) }
            self.bridge?.viewController?.present(sheet, animated: true) { call.resolve(["added": true]) }
        }
    }

    // MARK: Settings

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else { return call.reject("no settings") }
            UIApplication.shared.open(url)
            call.resolve()
        }
    }
}
