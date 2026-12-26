# Knuckle Jungle: go online, then make the APK (Meta Quest)

## 1. Put it online
1. Upload these files to a new GitHub repository (keep the `public` folder).
2. On render.com: New > Web Service > pick the repository.
   Build command: `npm install`   Start command: `npm start`
3. Open your https://YOUR-NAME.onrender.com link in two tabs. Choose "Real people"
   and the same server and map in both. You should see the other gorilla.
4. Open the link in the Quest browser and press Enter VR.

## 2. Make the APK (on a computer with Node.js)
    npm install --global @meta-quest/bubblewrap-cli
    mkdir apk
    cd apk
    bubblewrap init --manifest=https://YOUR-NAME.onrender.com/manifest.webmanifest --metaquest
Choose **immersive** mode. Let it install the Java/Android tools and create a key.
    keytool -list -v -keystore android.keystore -alias android
Copy the SHA256 line. Create `public/.well-known/assetlinks.json` in your repository:

    [{"relation":["delegate_permission/common.handle_all_urls"],
      "target":{"namespace":"android_app","package_name":"YOUR.PACKAGE.NAME",
                "sha256_cert_fingerprints":["YOUR:SHA256"]}}]

Wait for Render to redeploy, then:

    bubblewrap build

The APK is `app-release-signed.apk`. With developer mode on and the headset plugged in:

    adb install app-release-signed.apk

Back up `android.keystore` and its password. You need them to update the app.
Do not upload the keystore to GitHub.
