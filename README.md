<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/moroso-brand/moroso-lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="design/moroso-brand/moroso-lockup.svg" />
    <img src="design/moroso-brand/moroso-lockup.svg" alt="Moroso" width="220" />
  </picture>

  <p><strong>Gastos compartidos en grupo, simples y sin vueltas.</strong></p>

  <p>
    <a href="https://holamoroso.web.app"><strong>Abrir app</strong></a>
    ·
    <a href="https://holamoroso.web.app/demo"><strong>Probar demo</strong></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=white" alt="React" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/Firebase-11-DD2C00?style=flat-square&logo=firebase&logoColor=white" alt="Firebase" />
    <a href="https://github.com/m4tiasnt/moroso/actions/workflows/ci.yml">
      <img src="https://github.com/m4tiasnt/moroso/actions/workflows/ci.yml/badge.svg" alt="CI" />
    </a>
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/Licencia-MIT-1E293B?style=flat-square" alt="Licencia MIT" />
    </a>
  </p>
</div>

---

## Qué es Moroso

Una app web pensada para dividir gastos en viajes, salidas o convivencias sin fricción. Creás un grupo, compartís el link y cada persona carga lo suyo desde el celular o la computadora.

### Lo principal

- **Sin cuentas ni registro:** cada grupo funciona con un link o código para compartir.
- **Multimoneda:** registrá gastos en distintas monedas y seguí los saldos de cada una por separado, con cotizaciones de referencia.
- **Balances claros y pagos rápidos:** calcula quién le debe a quién con la menor cantidad de transferencias, y permite copiar alias/CBU y monto para saldar en un toque.
- **Reparto flexible:** gastos entre uno o varios pagadores (partes iguales o montos exactos), pagos entre integrantes e ingresos compartidos.
- **Comprobantes y control:** adjuntá fotos de tickets (comprimidas en el dispositivo), filtrá movimientos, revisá desgloses por categoría o moneda, exportá a CSV y consultá el historial de cambios.
- **Rápida y offline-first:** sincronización en tiempo real con caché local para seguir consultando y cargando gastos aunque falle la conexión, con modo claro y oscuro.

---

## Stack técnico

| Capa | Tecnología |
| --- | --- |
| Interfaz | React 19, TypeScript, Tailwind CSS v4 |
| Rutas y validación | React Router, Zod |
| Build | Vite |
| Backend y Hosting | Firebase (Firestore, Anonymous Auth, Hosting) |
| Testing | Vitest, Playwright |

## Arquitectura

- **Motor financiero (`src/engine/`):** cálculos en centavos (enteros) para evitar errores de redondeo, prorrateo determinista y simplificación de deudas, cubierto con tests unitarios.
- **Seguridad ([`firestore.rules`](./firestore.rules)):** acceso únicamente por ID exacto de grupo (sin listado público de salas), autenticación anónima obligatoria, validación de esquema e historial de cambios solo de escritura.
- **PWA:** caché local persistente en Firestore y actualización automática del service worker.

---

## Correrlo en local

Requiere **Node.js 22+**.

```bash
git clone https://github.com/m4tiasnt/moroso.git
cd moroso
npm install
cp .env.example .env.local
```

Completá las variables `VITE_FIREBASE_*` en `.env.local` con las credenciales de tu proyecto de Firebase y levantá el servidor:

```bash
npm run dev
```

> **Tip:** la ruta `/demo` funciona localmente sin configurar Firebase.

---

## Scripts

| Script | Descripción |
| --- | --- |
| `npm run dev` | Inicia el servidor de desarrollo con Vite. |
| `npm run build` | Verifica tipos y compila la app en `dist/`. |
| `npm run preview` | Sirve localmente el build de producción. |
| `npm run typecheck` | Chequea tipos de TypeScript sin emitir archivos. |
| `npm run test` | Ejecuta los tests unitarios con Vitest. |
| `npm run test:watch` | Corre Vitest en modo watch. |
| `npm run test:ios` | Ejecuta los tests end-to-end con Playwright. |

---

## Deploy

El deploy a Firebase Hosting y la actualización de reglas de Firestore corren automáticamente desde [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) en cada push a `main` (o manualmente). La configuración de hosting, rewrites y caché está en [`firebase.json`](./firebase.json).

**GitHub Secrets requeridos:**

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MEASUREMENT_ID` *(opcional)*
- `FIREBASE_SERVICE_ACCOUNT`

---

## Contribuir y licencia

¿Encontraste un bug o tenés una idea? Abrí un [Issue](https://github.com/m4tiasnt/moroso/issues) o enviá un Pull Request con `npm run typecheck` y `npm test` en verde.

Distribuido bajo licencia **MIT** — ver [`LICENSE`](./LICENSE).
