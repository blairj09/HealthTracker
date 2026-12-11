# Android app (Capacitor)

The Android app is the same web app wrapped by [Capacitor](https://capacitorjs.com), plus native pieces for things a browser cannot do:

| Feature | How |
| --- | --- |
| Pixel Watch heart rate + temperature | Health Connect via `@capgo/capacitor-health` (read-only; only `READ_HEART_RATE` and `READ_BODY_TEMPERATURE` are requested) |
| Reminders that fire with the app closed | `@capacitor/local-notifications`, planned 7 days ahead and re-planned on each open/save |
| Share / export CSV | `@capacitor/filesystem` + `@capacitor/share` |

`native.js` is the only web file that knows about Android; in a normal browser it does nothing, so the PWA keeps working.

## You do not need Android Studio

GitHub Actions builds everything (`.github/workflows/android.yml`). Every push and PR produces an installable **debug APK** artifact. Pushes to `main` also produce a signed **release AAB** once the upload-key secrets below exist.

## One-time Play Store setup

1. **Upload key** (on any computer with Java; keep the file and passwords safe, you cannot recover them):
   ```sh
   keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 upload.jks   # macOS: base64 -i upload.jks
   ```
2. **GitHub secrets** (repo Settings → Secrets and variables → Actions): `UPLOAD_KEYSTORE_BASE64` (the base64 output), `UPLOAD_KEYSTORE_PASSWORD`, `UPLOAD_KEY_ALIAS` (`upload`), `UPLOAD_KEY_PASSWORD`.
3. **Play Console → Create app**: package name `me.jamesblair.healthtracker`. Keep Play App Signing on (the default); Google holds the real signing key, the upload key above only proves uploads are yours.
4. **Store forms**: privacy policy URL `https://jamesblair.me/tools/health-tracker/privacy.html`; Data safety (health info collected: no, nothing leaves the device); Health apps declaration; and the **Health Connect permissions declaration** for heart rate and body temperature (reason: pre-fill the user's own check-ins, nothing shared).
5. **Release**: run the workflow on `main`, download the `health-check-in-release-aab` artifact, upload it to **Testing → Internal testing**, add the user's Gmail under testers, and open the opt-in link on their phone. Internal testing needs no review wait and no 12-tester rule, which is right for a one-person app.

## On the phone

Install Health Connect if it is not built in (Android 13 and older), make sure the Pixel Watch / Fitbit app is syncing into it, then Settings → Connect Health Connect in the app. The check-in screen's “Use watch data” fills heart rate (newest reading from the last 30 minutes) and attaches body temperature (newest from the last 24 hours). Temperature is only there if the watch writes it to Health Connect.

## Not in the Android app yet

Google Sheets sync (Google's web sign-in popup does not work inside an Android WebView). It needs native Google sign-in and an Android OAuth client; planned as the next step. Share CSV works meanwhile.

## Local development

`npm install`, then `npm run sync` (copies the web files to `www/` and runs `cap sync`). Open `android/` in Android Studio to run on a device, or just let CI build it.
