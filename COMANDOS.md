# 📖 Comandos del Bot — Guía por roles

Documento para el equipo de **Support**. Aquí están todos los comandos, quién puede usarlos y cómo funcionan los sistemas automáticos.

---

## 🔑 Permisos: quién puede usar qué

El bot comprueba el permiso en el momento del comando, así que **no hace falta reiniciar nada**.

| Nivel | Quién lo tiene | Cómo lo comprueba el bot |
|---|---|---|
| **Staff / Support** | Rol <@&1447233219215753310> | `member.roles.cache.has('1447233219215753310')` |
| **Admin** | Permiso **Administrador** del servidor, o cualquier rol con ese permiso | `member.permissions.has(Administrator)` |
| **Todos** | Cualquier miembro | Sin comprobación |

> ✅ **Importante:** el rol <@&1447233219215753310> (**Support**) tiene **exactamente el mismo acceso que un Administrador** para todos los comandos del bot. No necesitas ser Administrador del servidor: con ese rol ya puedes usar `!say`, `!rename`, `!posible`, `!buyer`, `!content`, `!ticket-system` y `/addroleall`.

Si no tienes permiso, el bot borra tu mensaje y no hace nada (o responde `no permission.` durante 4 segundos).

---

## 📊 Resumen rápido por rol

### 🛡️ Solo Staff / Admin (6 comandos)

| Comando | Alternativas | Dónde funciona |
|---|---|---|
| `!ticket-system` | `!ticketsystem`, `!ticketpanel` | Cualquier canal |
| `!rename <nombre>` | `!renombrar` | **Solo** categoría de tickets |
| `!posible` | `!posiblecomprador` | **Solo** categoría de tickets |
| `!buyer <id>` | `!comprador` | Cualquier canal |
| `!content` | `!contenido`, `!media` | Cualquier canal |
| `!say <mensaje>` | `!decir`, `!hablar` | Cualquier canal |
| `/addroleall <rol>` | — | Cualquier canal |

### 👥 Para todos los miembros (2 comandos)

| Comando | Alternativas | Qué hace |
|---|---|---|
| `!afk` | `!ausente` | Activa/desactiva tu estado de ausente |
| `!help` | `!ayuda`, `!comandos`, `!commands` | Te manda la lista de comandos por DM |

---

# 🛡️ COMANDOS DE STAFF

## 🎫 Tickets

### `!ticket-system`
**Alternativas:** `!ticketsystem`, `!ticketpanel`
**Permisos:** Admin / Support
**Dónde:** en el canal donde quieras el panel

Publica el panel de tickets con el botón **Open Ticket**.

```
!ticket-system
```

- Manda un embed titulado *Support* con el texto: *"For support of our products or Discord questions, open a ticket."*
- Botón azul **Open Ticket** debajo.
- Al pulsarlo, el bot crea un canal en la categoría de tickets y menciona al rol Support.
- El canal nuevo se llama `ticket-<id del usuario>` y solo lo ven el cliente, el staff y los admins.
- Dentro del ticket hay dos botones: **Claim** (reclamar) y **Close** (cerrar con motivo obligatorio).
- Tu mensaje del comando se borra solo.

> ⚠️ Úsalo **una vez** por canal. Si lo repites, aparecen paneles duplicados.

---

### `!rename <nombre>`
**Alternativas:** `!renombrar`
**Permisos:** Admin / Support
**Dónde:** **solo** dentro de la categoría de tickets (`1455370729020199033`)

Renombra el canal actual.

```
!rename cliente-pagado
!rename maria 2024
```

- Fuera de la categoría responde: *"this command only works in channels inside the ticket category"*.
- Sin nombre: *"usage: `!rename <new name>`"*.
- Se corta a **100 caracteres** (límite de Discord).
- Necesita el permiso **Manage Channels** en ese canal.
- Tu mensaje se borra solo y el cambio queda en logs.

> 💡 Uso típico: `cliente-pagado`, `pendiente`, `resuelto`, o el nombre del cliente.

---

### `!posible`
**Alternativas:** `!posiblecomprador`
**Permisos:** Admin / Support
**Dónde:** **solo** dentro de la categoría de tickets

Renombra el canal a **`posible-comprador(n)`** con numeración automática.

```
!posible
```

- Resultado: `posible-comprador(1)`, `posible-comprador(2)`, etc.
- Coge el **número más alto** que exista en la categoría y suma **1**. Si existen `(1)` y `(3)`, el siguiente es `(4)`.
- Si el canal **ya era** `posible-comprador(n)`, **mantiene su número** (no lo duplica).
- Solo cuenta canales dentro de la categoría de tickets.

> 💡 Uso típico: marcar tickets de clientes interesados que aún no han comprado.

---

## 👤 Usuarios

### `!buyer <id>`
**Alternativas:** `!comprador`
**Permisos:** Admin / Support

Da el rol **Buyer** y manda un **DM** con la información de acceso al producto.

```
!buyer 123456789012345678
```

Qué hace, en orden:

1. Valida que el ID tenga **17–20 dígitos**.
2. Comprueba que el usuario **esté en el servidor**.
3. Añade el rol Buyer (`1554506691486294109`) si no lo tenía.
4. Envía **un DM con dos embeds: español 🇪🇸 e inglés 🇺🇸**, con:
   - el canal del producto,
   - el canal del **loader** (dónde descargarlo),
   - el aviso de seguir las instrucciones para evitar **baneos futuros**,
   - el canal de soporte.
5. Confirma en el canal: *"✅ role given to @user and DM sent."*
6. Todo queda en logs.

**Errores posibles:**

| Mensaje | Significado | Solución |
|---|---|---|
| `usage: !buyer <user id>` | ID mal escrito | Usa el ID numérico |
| `user ... is not in this server` | No está en el servidor | Invítalo primero |
| `failed to add role: ...` | El bot no puede asignarlo | Ver nota abajo |
| `⚠️ role given, but the DM could not be sent` | Tiene los DMs cerrados | El rol **sí** se asignó; avísale por ticket |

> ⚠️ **Requisito:** el rol del **bot** debe estar **por encima** del rol Buyer en la jerarquía, y el bot necesita **Manage Roles**.

**Cómo obtener el ID:** activa *Modo desarrollador* (Ajustes → Avanzado), clic derecho sobre el usuario → **Copiar ID de usuario**.

---

### `/addroleall <rol>`
**Tipo:** slash command
**Permisos:** Admin / Support

Añade un rol a **todos** los miembros que aún no lo tengan.

```
/addroleall rol:@Verificado
```

- Omite bots automáticamente.
- Omite a quien ya tiene el rol.
- Va uno a uno con pausa de 250 ms para no ser bloqueado por Discord.
- Al terminar: `roles applied: X/Y (skipped: Z, failed: W)`.
- Solo **tú** ves la respuesta (efímera).

> ⚠️ En servidores grandes tarda mucho y el bot debe estar en línea. No lo ejecutes dos veces seguidas.

---

## 📢 Comunicación

### `!content`
**Alternativas:** `!contenido`, `!media`
**Permisos:** Admin / Support

Publica el formulario de **content media** en dos embeds (español e inglés).

```
!content
```

**🇪🇸 Español**

| Campo |
|---|
| TikTok / YT Channel Link |
| Seguidores / Suscriptores |
| Vídeo con más / menos visitas |
| Calidad de edición / (Inglés) |

**🇺🇸 English**

| Field |
|---|
| TikTok / YT Channel Link |
| Followers / Subscribers |
| Video with most / least views |
| Editing quality / (English) |

- Cada campo viene con un `—` como hueco para rellenar.
- Tu mensaje del comando se borra solo.
- Se registra en logs.

> 💡 Úsalo para pedir los datos a alguien que quiera colaborar o vender contenido.

---

### `!say <mensaje>`
**Alternativas:** `!decir`, `!hablar`
**Permisos:** Admin / Support

El bot escribe lo que le digas.

```
!say Bienvenidos al servidor
!say #anuncios Mantenimiento esta noche a las 22:00
```

- Sin canal: escribe en el canal actual.
- Con `#canal` o un ID delante: escribe **en ese** canal.
- Tu mensaje se borra solo.
- Si no escribes texto, te manda el uso por DM.
- Queda registrado en logs.

> 💡 Ideal para anuncios como si los escribiera el bot.

---

# 👥 COMANDOS PARA TODOS

### `!afk`
**Alternativas:** `!ausente`
**Permisos:** Todos

Activa o desactiva tu estado de **ausente**.

```
!afk
```

- Te manda un **DM** con dos botones: **Enable** y **Disable**.
- Mientras estés AFK:
  - tu apodo se actualiza con **`[AFK]`**,
  - quien te mencione recibe un **aviso**,
  - las menciones repetidas pueden acabar en **mute**.
- Si tienes los DMs cerrados, el panel sale en el canal y se borra a los 15 s.

---

### `!help`
**Alternativas:** `!ayuda`, `!comandos`, `!commands`
**Permisos:** Todos

Te envía **por DM** la lista de comandos. Si no puede, la publica en el canal y la borra a los 15 s.

---

# 🤖 SISTEMAS AUTOMÁTICOS

No hay que ejecutar nada: funcionan solos.

## ⏱️ Inactividad de tickets

Vigila **solo** los canales de la categoría de tickets. Revisa cada **5 minutos**.

| Situación | Qué hace el bot |
|---|---|
| Staff escribió y el **cliente** lleva **6 h** callado | Ping al cliente: *"seguimos esperando tu respuesta... si no contestas en 24 h se cerrará"* |
| Staff escribió y el **cliente** lleva **24 h** callado | **Cierra el ticket** automáticamente (motivo `timeout`) |
| Cliente escribió y el **staff** lleva **6 h** callado | Ping al rol Support |
| Cliente escribió y el **staff** lleva muchas horas callado | Solo ping, **nunca cierra** |

Detalles:

- **Un solo aviso por ciclo**: no repite hasta que alguien hable. Sin spam.
- **El reloj se reinicia** cuando cualquiera de los dos responde.
- **Al cerrar por timeout**: avisa al cliente por DM, guarda en logs quién era el ticket y los últimos 50 mensajes, y borra el canal.
- El margen real es de 6 h a 6 h 5 min, porque revisa cada 5 min.

> ⚠️ Los contadores viven **en memoria**. Si Render reinicia el bot, vuelven a empezar. Con el auto-ping activo, los reinicios son raros.

## 🛡️ Protección

- **Anti-bot trap** — canal trampa: borra el mensaje y mutea 10 min a quien escriba (salvo admins).
- **Anti-invite / anti-enlaces** — borra mensajes con enlaces no permitidos. Avisos repetidos → mute de 60 s.

## ✅ Verificación

- Botón para dar el rol **Verificado** (`1447233268050165912`).
- Backfill automático del rol en los últimos 24 h.

## 📈 Estado del bot

Publica y actualiza **cada 5 minutos** un embed con: ping, uptime, servidores, miembros, canales, comandos, memoria y versión de Node.

## 🔄 Auto-ping (mantiene el bot despierto)

Render Free duerme el servicio a los ~15 min sin tráfico. El bot se pinguea **a sí mismo cada 10 minutos** para evitarlo.

- No necesita ninguna cuenta externa.
- **No depende de tu ordenador**: puedes apagarlo sin problema.
- Configurable con la variable de entorno `KEEP_ALIVE_URL`.

## 📝 Logs

Registra en el canal de logs: cada comando usado, quién lo usó, sobre quién y en qué canal.

---

# 📋 Tabla completa de referencia

| Comando | Alternativas | Permiso | Dónde |
|---|---|---|---|
| `!ticket-system` | `!ticketsystem`, `!ticketpanel` | Staff / Admin | Cualquier canal |
| `!rename <nombre>` | `!renombrar` | Staff / Admin | Solo categoría tickets |
| `!posible` | `!posiblecomprador` | Staff / Admin | Solo categoría tickets |
| `!buyer <id>` | `!comprador` | Staff / Admin | Cualquier canal |
| `!content` | `!contenido`, `!media` | Staff / Admin | Cualquier canal |
| `!say <mensaje>` | `!decir`, `!hablar` | Staff / Admin | Cualquier canal |
| `/addroleall <rol>` | — | Staff / Admin | Cualquier canal |
| `!afk` | `!ausente` | Todos | Cualquier canal |
| `!help` | `!ayuda`, `!comandos`, `!commands` | Todos | Cualquier canal |

---

# 🔢 IDs de referencia

| Elemento | ID |
|---|---|
| Rol **Support / Staff** | `1447233219215753310` |
| Rol **Buyer** | `1554506691486294109` |
| Rol **Verificado** | `1447233268050165912` |
| Categoría de **tickets** | `1455370729020199033` |
| Canal de **producto** | `1571415999163404298` |
| Canal de **loader** | `1571760497718722630` |
| Canal de **soporte** | `1447234427083161810` |
| Canal de **logs** | `1517588518249955479` |
| Canal **anti-bot trap** | `1561728141808893962` |

---

# ❓ Preguntas frecuentes

**No tengo el rol Support, ¿qué pasa?**
El bot borra tu mensaje y no ejecuta nada. Pide el rol a un administrador.

**¿Puedo usar los comandos en cualquier canal?**
Los de staff sí, salvo `!rename` y `!posible`, que solo funcionan dentro de la categoría de tickets.

**El bot no responde, ¿qué hago?**
Comprueba el uptime en el embed de estado. Si el proceso está caído, avisa a un administrador.

**¿El bot borra mis mensajes?**
Sí, los comandos de staff borran el mensaje original para mantener el canal limpio. Los mensajes de usuarios normales no se tocan (salvo anti-enlaces y el canal trampa).

**¿Cómo sé qué comandos existen?**
Escribe `!help` y te llega la lista por DM.
