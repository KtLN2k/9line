package il.co.nineline.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SessionVault")
public class SessionVaultPlugin extends Plugin {
    private static final String KEY_ALIAS = "il.co.nineline.app.session";
    private static final String TOKEN = "token";
    private static final int IV_BYTES = 12;

    private SharedPreferences storage() {
        return getContext().getSharedPreferences("session-vault", Context.MODE_PRIVATE);
    }

    private synchronized SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.getKey(KEY_ALIAS, null) instanceof SecretKey key) return key;

        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
            KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }

    @PluginMethod
    public void read(PluginCall call) {
        // Upgrade from an earlier debug build: discard its unencrypted Preferences token.
        getContext().getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE)
            .edit().remove("nl_session").apply();
        String encoded = storage().getString(TOKEN, null);
        if (encoded == null) {
            call.resolve(new JSObject());
            return;
        }
        try {
            byte[] box = Base64.decode(encoded, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, box, 0, IV_BYTES));
            byte[] token = cipher.doFinal(box, IV_BYTES, box.length - IV_BYTES);
            call.resolve(new JSObject().put(TOKEN, new String(token, StandardCharsets.UTF_8)));
        } catch (Exception error) {
            call.reject("Session storage is unavailable");
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        String token = call.getString(TOKEN);
        if (token == null || token.isEmpty()) {
            call.reject("A session token is required");
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = cipher.getIV();
            if (iv.length != IV_BYTES) throw new GeneralSecurityException("Invalid IV length");
            byte[] ciphertext = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
            byte[] box = ByteBuffer.allocate(iv.length + ciphertext.length).put(iv).put(ciphertext).array();
            if (!storage().edit().putString(TOKEN, Base64.encodeToString(box, Base64.NO_WRAP)).commit()) {
                call.reject("Could not save the session");
                return;
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("Session storage is unavailable");
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        if (storage().edit().remove(TOKEN).commit()) call.resolve();
        else call.reject("Could not clear the session");
    }
}
