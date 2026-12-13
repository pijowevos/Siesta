# Siesta — Tracker adaptativo de siestas

Web app PWA y aplicación Android (`.apk`) centrada únicamente en el seguimiento y predicción inteligente de siestas, sin cuentas obligatorias ni servidores externos.

---

## Opción A — Instalar en iOS (iPhone/iPad) y generar `.apk` rápido

1. Sube esta carpeta a un alojamiento HTTPS gratuito:
   - **Netlify Drop**: arrastra la carpeta completa a [app.netlify.com/drop](https://app.netlify.com/drop).
   - **GitHub Pages**: sube este proyecto a un repositorio en GitHub y en *Settings → Pages* selecciona **Source: GitHub Actions**. El workflow `.github/workflows/deploy-pages.yml` publicará la web automáticamente.
2. **En iPhone / iPad (Safari)**:
   - Abre tu enlace HTTPS en Safari.
   - Pulsa **Compartir** → **Añadir a pantalla de inicio**.
   - Se abrirá a pantalla completa, con su icono y funcionamiento **offline**.
3. **Para obtener un `.apk` desde esa URL en 1 minuto**:
   - Entra en [PWABuilder](https://www.pwabuilder.com/), pega tu URL HTTPS y descarga el paquete **Android**.

---

## Opción B — Compilar `Siesta.apk` 100 % autónomo en GitHub (sin depender de ninguna URL)

Este proyecto incluye un envoltorio nativo en `android/` (`WebViewAssetLoader` + selector de archivos nativo para importar `.db`/`.csv` de Baby Daybook) y el workflow `.github/workflows/build-apk.yml`.

1. Crea un repositorio en GitHub (puede ser **privado**) y sube todos los archivos de esta carpeta.
2. Entra en la pestaña **Actions** de tu repositorio en GitHub.
3. Abre la ejecución de **Build Android APK** (o lánzala manualmente con *Run workflow*).
4. Al terminar (~2 minutos), descarga el archivo **`Siesta-apk`** desde la sección **Artifacts**, descomprime `Siesta.apk`, pásalo a tu Android e instálalo.

---

## Pruebas en el PC (servidor local)

```powershell
.\serve.ps1
```

Por defecto sirve en `http://localhost:8080/` (puedes usar `-Port 8081` si ese puerto está ocupado).
