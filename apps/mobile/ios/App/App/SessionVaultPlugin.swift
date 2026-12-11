import Capacitor
import Foundation
import Security

@objc(SessionVaultPlugin)
public final class SessionVaultPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SessionVaultPlugin"
    public let jsName = "SessionVault"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    private let entry: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "il.co.nineline.app.session",
        kSecAttrAccount as String: "token"
    ]

    @objc func read(_ call: CAPPluginCall) {
        // Upgrade from an earlier debug build: discard its unencrypted Preferences token.
        UserDefaults.standard.removeObject(forKey: "CapacitorStorage.nl_session")
        var item: CFTypeRef?
        var query = entry
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound {
            call.resolve()
        } else if status == errSecSuccess, let data = item as? Data,
                  let token = String(data: data, encoding: .utf8) {
            call.resolve(["token": token])
        } else {
            call.reject("Session storage is unavailable")
        }
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let token = call.getString("token"), !token.isEmpty else {
            call.reject("A session token is required")
            return
        }
        let data = Data(token.utf8)
        let attributes = [kSecValueData as String: data]
        var status = SecItemUpdate(entry as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            var item = entry
            item[kSecValueData as String] = data
            item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            status = SecItemAdd(item as CFDictionary, nil)
        }
        if status == errSecSuccess {
            call.resolve()
        } else {
            call.reject("Could not save the session")
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        let status = SecItemDelete(entry as CFDictionary)
        if status == errSecSuccess || status == errSecItemNotFound {
            call.resolve()
        } else {
            call.reject("Could not clear the session")
        }
    }
}
