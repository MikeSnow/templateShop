# App Android (APK)

La gestión (escáner, TPV, alta con fotos) funciona también como app Android con **Capacitor**,
reutilizando el mismo código. Además, desde el navegador del móvil se puede "Añadir a pantalla de inicio" (PWA).

## Requisitos
- Android Studio (incluye el SDK de Android y Java).

## Pasos
```bash
npm install @capacitor/android
npm run build
npx cap add android        # solo la primera vez: crea la carpeta android/
npx cap sync android
npx cap open android       # abre Android Studio → Build > Build APK(s)
```

Añade los permisos de cámara en `android/app/src/main/AndroidManifest.xml`:
```xml
<uses-permission android:name="android.permission.CAMERA" />
```

## Notas
- La app usa `HashRouter` y rutas relativas, así que funciona igual dentro de la APK.
- Con el backend local, la app del móvil y la web tienen **datos separados**. Para compartir el
  stock entre el PC de la tienda y el móvil hace falta el backend de producción (Supabase).
- Para una lectura de códigos todavía más rápida en Android se puede añadir el plugin nativo
  `@capacitor-mlkit/barcode-scanning` como alternativa al escáner web.
