import SwiftUI
import UIKit
import Capacitor
import FirebaseMessagingPlugin

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-card-pictures") {
            // Once the first screen is up, so the pictures never hold up the app opening.
            DispatchQueue.main.asyncAfter(deadline: .now() + 15) { self.drawCards() }
        }
        #endif
        return true
    }

    #if DEBUG
    // Test builds only: draws the lock screen card at each step into Documents, for scripts/app/ios-look.sh.
    @MainActor private func drawCards() {
        let turn = Date().addingTimeInterval(24 * 60).timeIntervalSince1970 * 1000
        let states: [(String, QueuePlace.ContentState)] = [
            ("1-waiting", .init(headline: "3rd in line", detail: "Set off at about 3:05 pm", ahead: 2, turnAt: turn, leaveAt: turn, step: 1, trip: "2.0 miles · 8 min by car · 38 min on foot", stage: "waiting")),
            ("2-go", .init(headline: "Time to set off", detail: "2nd in line", ahead: 1, turnAt: turn, leaveAt: 0, step: 2, trip: "2.0 miles · 8 min by car · 38 min on foot", stage: "go")),
            ("3-turn", .init(headline: "It’s your turn", detail: "Chair 2 with Jay", ahead: 0, turnAt: 0, leaveAt: 0, step: 3, trip: "", stage: "turn")),
        ]
        guard let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        for (name, state) in states {
            let card = PlaceCard(shop: "Hampton Barbers", number: 7, state: state, stale: false)
                .frame(width: 370).background(cardInk, in: RoundedRectangle(cornerRadius: 24))
            let picture = ImageRenderer(content: card)
            picture.scale = 3
            try? picture.uiImage?.pngData()?.write(to: folder.appendingPathComponent("card-\(name).png"))
        }
    }
    #endif

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    // Turn alerts: Apple's address for this phone goes to Firebase, which sends the messages.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}
