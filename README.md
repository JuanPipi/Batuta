# Batuta

Un centro de mando para dirigir varias sesiones de Claude Code a la vez.

![Batuta con tres sesiones abiertas](assets/captura.png)

*Captura con datos de ejemplo.*

**In English:** Batuta is a desktop app that runs several Claude Code sessions side by side, lets one of them direct the others, and schedules recurring tasks. It uses your own Claude Code login, so no API key is needed. The interface is in Spanish.

## Qué hace

- **Chat y Código.** Chat es para conversar y no tiene acceso a tus archivos. Código es Claude Code en su terminal. Un chat puede pasar a código sin perder la conversación.
- **La estrella.** Con tres o más abiertos, el primero puede repartir trabajo entre los demás, esperar sus respuestas y darte un solo resumen.
- **Especializado.** Un equipo en su propia pestaña: un director con Datos, Motor y Pruebas.
- **Programados.** Tareas cada tantos minutos, diarias, semanales o de una sola vez, con el historial y el chat de cada ejecución.
- **Historial.** Tus conversaciones de Claude Code, con buscador. Un clic las reabre.
- **Imágenes.** Pégalas, arrástralas o elígelas con «+ img», tanto en Chat como en Código.
- **Estado.** Contexto del chat, uso de 5 horas y semanal, y el estado de Claude, Cloudflare y GitHub.

## Requisitos

- [Claude Code](https://claude.com/claude-code) instalado y con la sesión iniciada. Funciona con tu suscripción.
- Node.js 22.12 o más nuevo.
- `curl`, que ya viene con Windows 10 y 11, macOS y la mayoría de las distribuciones de Linux.

Está probado en Windows 11. Debería funcionar en macOS y Linux, pero todavía no se probó.

## Instalar

```
git clone https://github.com/JuanPipi/Batuta.git
cd Batuta
npm install
npm start
```

## Configurar

Es opcional. Batuta lee `config.json` de su carpeta de datos: `%APPDATA%\Batuta` en Windows, `~/Library/Application Support/Batuta` en macOS y `~/.config/Batuta` en Linux.

```json
{
  "folder": "C:\\proyectos",
  "services": [
    { "name": "Claude", "statuspage": "https://status.claude.com" },
    { "name": "Mi servidor", "url": "https://ejemplo.com/salud" },
    { "name": "Mi MCP", "mcp": "nombre-del-servidor" }
  ],
  "team": [
    { "name": "Guion", "role": "Escribes el guion." },
    { "name": "Revisión", "role": "Revisas ritmo y textos." }
  ],
  "pet": { "name": "Tetera" }
}
```

`pet` enciende una tetera en el panel Estado, con el nombre que quieras: echa vapor cuando hay trabajo y silba cuando alguien te espera. Sin esa línea, no aparece.

`statuspage` sirve para páginas de estado hechas con Statuspage. `url` acepta cualquier dirección que responda bien cuando el servicio está en pie. `mcp` es el nombre de un servidor MCP que ya tengas en Claude Code: se revisa cada 5 minutos con `claude mcp get`, sin usar el modelo.

## Antes de usarlo

- **Gasta de tu límite.** Cada sesión que trabaja consume de tu plan. Batuta no deja encargar ni programar trabajo si ya hay seis en marcha.
- **Respeta tus permisos.** Cada sesión de Código usa tu configuración de Claude Code. El director solo puede escribirle a una sesión libre, para no aceptar un permiso por ti.
- **Los programados corren solos.** Solo con Batuta abierta, y lo que pida permiso se rechaza.
- **Todo queda en tu computadora.** Batuta no tiene servidor propio ni recoge datos. Solo consulta las páginas de estado; lo demás lo hace Claude Code.

## Probar

`npm test` corre las pruebas rápidas. `npx electron test/e2e.js` y `npx electron test/e2e-dirigir.js` usan Claude de verdad y gastan un poco de tu límite.

## Licencia

MIT. Proyecto independiente, sin relación con Anthropic. Claude es una marca de Anthropic.
