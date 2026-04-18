const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionsBitField,
} = require("discord.js");
const fs    = require("fs");
const path  = require("path");
const axios = require("axios");
require("dotenv").config();

// ══════════════════════════════════════════════════════════════════
//  ⚙️  CONFIG — editá estos valores en tu archivo .env
// ══════════════════════════════════════════════════════════════════
const GUILD_ID    = process.env.GUILD_ID  || "1466613977969852439";
const DUENO_ID    = process.env.DUENO_ID  || "1272066173810380861";
const PREFIX      = "!";
const CUENTA_PAGO = process.env.CUENTA_PAGO || "TuUsuario#0000"; // ← Cambiá esto

// Precios de trámites
const PRECIO_DNI      = 300;
const PRECIO_VEHICULO = 600;
const PRECIO_LICENCIA = { "1 año": 500, "2 años": 800, "3 años": 1100 };

// ══════════════════════════════════════════════════════════════════
//  📁  ARCHIVOS DE DATOS
// ══════════════════════════════════════════════════════════════════
const FILE = {
  DNI:         "data/dni.json",
  LICENCIA:    "data/licencia.json",
  VEHICULO:    "data/vehiculos.json",
  PATENTE:     "data/patentes.json",
  MODERACION:  "data/moderacion.json",
  FORMULARIOS: "data/formularios.json",
  RESPUESTAS:  "data/respuestas.json",
  TICKETS:     "data/tickets.json",
};

// ══════════════════════════════════════════════════════════════════
//  🛠️  UTILIDADES
// ══════════════════════════════════════════════════════════════════
function cargar(archivo) {
  if (!fs.existsSync(archivo)) return {};
  try { return JSON.parse(fs.readFileSync(archivo, "utf-8")); }
  catch { return {}; }
}

function guardar(archivo, datos) {
  const dir = path.dirname(archivo);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(archivo, JSON.stringify(datos, null, 2), "utf-8");
}

function getWarnData(userId, guildId) {
  const datos = cargar(FILE.MODERACION);
  return datos[`${guildId}_${userId}`] ?? { warns: [], banned: false };
}

function validarFecha(str) {
  if (!str) return false;
  const parts = str.split("/");
  if (parts.length !== 3) return false;
  const [d, m, y] = parts.map(Number);
  if (!d || !m || !y || y < 1900 || y > 2100) return false;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function formatFecha(iso) {
  try { return new Date(iso).toLocaleDateString("es-AR"); }
  catch { return "—"; }
}

// ══════════════════════════════════════════════════════════════════
//  🎮  ROBLOX API
// ══════════════════════════════════════════════════════════════════
async function getRobloxUserId(username) {
  try {
    const { data } = await axios.post(
      "https://users.roblox.com/v1/usernames/users",
      { usernames: [username], excludeBannedUsers: false },
      { timeout: 8000 }
    );
    return data?.data?.[0]?.id ?? null;
  } catch { return null; }
}

async function getRobloxAvatar(userId) {
  try {
    const { data } = await axios.get(
      `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=420x420&format=Png&isCircular=false`,
      { timeout: 8000 }
    );
    return data?.data?.[0]?.imageUrl ?? null;
  } catch { return null; }
}

async function getRobloxInfo(username) {
  if (!username) return null;
  const userId = await getRobloxUserId(username);
  if (!userId) return null;
  const [infoResp, avatarUrl] = await Promise.all([
    axios.get(`https://users.roblox.com/v1/users/${userId}`, { timeout: 8000 }).catch(() => null),
    getRobloxAvatar(userId),
  ]);
  return {
    id:        userId,
    created:   infoResp?.data?.created ?? null,
    avatarUrl: avatarUrl,
    username:  infoResp?.data?.name ?? username,
  };
}

// ══════════════════════════════════════════════════════════════════
//  🤖  CLIENTE
// ══════════════════════════════════════════════════════════════════
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMembers,
  ],
});

// ══════════════════════════════════════════════════════════════════
//  📋  DEFINICIÓN DE SLASH COMMANDS
// ══════════════════════════════════════════════════════════════════
const commands = [

  new SlashCommandBuilder()
    .setName("estadisticas")
    .setDescription("📊 Ver estadísticas del servidor"),

  new SlashCommandBuilder()
    .setName("perfil")
    .setDescription("👤 Ver perfil de un usuario")
    .addUserOption(o => o.setName("usuario").setDescription("Usuario a ver")),

  new SlashCommandBuilder()
    .setName("roblox")
    .setDescription("🎮 Ver información de Roblox de un usuario")
    .addUserOption(o => o.setName("usuario").setDescription("Usuario de Discord").setRequired(true)),

  // ─ DNI ──────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName("crear-dni")
    .setDescription("🪪 Crear tu Documento Nacional de Identidad")
    .addStringOption(o => o.setName("nombre").setDescription("Tu nombre").setRequired(true))
    .addStringOption(o => o.setName("apellido").setDescription("Tu apellido").setRequired(true))
    .addStringOption(o => o.setName("fecha_nacimiento").setDescription("Fecha de nacimiento DD/MM/AAAA").setRequired(true))
    .addStringOption(o => o.setName("nacionalidad").setDescription("Nacionalidad").setRequired(true))
    .addStringOption(o => o.setName("profesion").setDescription("Profesión").setRequired(true))
    .addStringOption(o =>
      o.setName("genero").setDescription("Género").setRequired(true)
        .addChoices(
          { name: "Masculino", value: "Masculino" },
          { name: "Femenino",  value: "Femenino"  },
          { name: "Otro",      value: "Otro"       }
        )
    )
    .addStringOption(o => o.setName("altura").setDescription("Altura en cm (ej: 175)").setRequired(true))
    .addStringOption(o => o.setName("peso").setDescription("Peso en kg (ej: 70)").setRequired(true))
    .addStringOption(o => o.setName("usuario_roblox").setDescription("Tu usuario exacto de Roblox (para la foto de perfil)").setRequired(true)),

  new SlashCommandBuilder()
    .setName("ver-dni")
    .setDescription("🪪 Ver tu DNI"),

  new SlashCommandBuilder()
    .setName("eliminar-dni")
    .setDescription("🗑️ Eliminar tu DNI"),

  // ─ VEHÍCULO ─────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName("registrar-vehiculo")
    .setDescription("🚗 Registrar un vehículo")
    .addStringOption(o => o.setName("propietario").setDescription("Nombre del propietario").setRequired(true))
    .addStringOption(o => o.setName("marca").setDescription("Marca").setRequired(true))
    .addStringOption(o => o.setName("modelo").setDescription("Modelo").setRequired(true))
    .addStringOption(o => o.setName("version").setDescription("Versión").setRequired(true))
    .addStringOption(o => o.setName("año").setDescription("Año").setRequired(true))
    .addStringOption(o => o.setName("patente").setDescription("Patente").setRequired(true))
    .addStringOption(o => o.setName("imagen").setDescription("URL de imagen del vehículo (opcional)")),

  new SlashCommandBuilder()
    .setName("ver-vehiculo")
    .setDescription("🚗 Ver tu vehículo registrado"),

  // ─ LICENCIA ─────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName("emitir-licencia")
    .setDescription("🪪 Solicitar licencia de conducir (genera un ticket de examen teórico)")
    .addStringOption(o => o.setName("nombre").setDescription("Tu nombre").setRequired(true))
    .addStringOption(o => o.setName("apellido").setDescription("Tu apellido").setRequired(true))
    .addStringOption(o => o.setName("fecha_nacimiento").setDescription("Fecha de nacimiento DD/MM/AAAA").setRequired(true))
    .addStringOption(o =>
      o.setName("grupo_sanguineo").setDescription("Grupo sanguíneo").setRequired(true)
        .addChoices(
          { name: "A+",  value: "A+"  }, { name: "A-",  value: "A-"  },
          { name: "B+",  value: "B+"  }, { name: "B-",  value: "B-"  },
          { name: "AB+", value: "AB+" }, { name: "AB-", value: "AB-" },
          { name: "O+",  value: "O+"  }, { name: "O-",  value: "O-"  }
        )
    )
    .addStringOption(o => o.setName("nacionalidad").setDescription("Nacionalidad").setRequired(true))
    .addStringOption(o => o.setName("peso").setDescription("Peso en kg").setRequired(true))
    .addStringOption(o => o.setName("altura").setDescription("Altura en cm").setRequired(true))
    .addStringOption(o =>
      o.setName("duracion").setDescription("Duración de la licencia").setRequired(true)
        .addChoices(
          { name: "1 año  — $500",  value: "1 año"  },
          { name: "2 años — $800",  value: "2 años" },
          { name: "3 años — $1100", value: "3 años" }
        )
    )
    .addStringOption(o => o.setName("usuario_roblox").setDescription("Tu usuario exacto de Roblox (para la foto)").setRequired(true)),

  new SlashCommandBuilder()
    .setName("ver-licencia")
    .setDescription("🪪 Ver tu licencia de conducir"),

  new SlashCommandBuilder()
    .setName("eliminar-licencia")
    .setDescription("🗑️ Eliminar tu licencia de conducir"),

  // ─ MODERACIÓN ───────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName("warns")
    .setDescription("⚠️ Ver advertencias de un usuario")
    .addUserOption(o => o.setName("usuario").setDescription("Usuario")),

  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("🔨 Banear a un usuario")
    .addUserOption(o => o.setName("usuario").setDescription("Usuario a banear").setRequired(true))
    .addStringOption(o => o.setName("razon").setDescription("Razón del ban")),

  // ─ FORMULARIOS ──────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName("crearformulario")
    .setDescription("📝 Crear formulario (solo dueño)")
    .addStringOption(o => o.setName("nombre").setDescription("Nombre").setRequired(true))
    .addIntegerOption(o => o.setName("cantidad").setDescription("Preguntas (1-10)").setRequired(true)),

  new SlashCommandBuilder()
    .setName("borrarformulario")
    .setDescription("🗑️ Borrar formulario (solo dueño)"),

  new SlashCommandBuilder()
    .setName("verrespuestas")
    .setDescription("📨 Ver respuestas del formulario (solo dueño)"),

].map(c => c.toJSON());

// ══════════════════════════════════════════════════════════════════
//  📡  REGISTRAR COMANDOS
// ══════════════════════════════════════════════════════════════════
async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);
  try {
    console.log("⏳ Registrando slash commands...");
    await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, GUILD_ID), { body: commands });
    console.log("✅ Slash commands registrados correctamente");
  } catch (err) {
    console.error("❌ Error al registrar commands:", err.message);
  }
}

// ══════════════════════════════════════════════════════════════════
//  ✅  READY
// ══════════════════════════════════════════════════════════════════
client.once("ready", async () => {
  console.log(`\n✅ Bot online → ${client.user.tag}`);
  await registerCommands();
});

// ══════════════════════════════════════════════════════════════════
//  💬  COMANDOS CON PREFIJO !
// ══════════════════════════════════════════════════════════════════
client.on("messageCreate", async (msg) => {
  if (!msg.content.startsWith(PREFIX) || msg.author.bot) return;
  const args = msg.content.slice(PREFIX.length).trim().split(/\s+/);
  const cmd  = args.shift().toLowerCase();

  // ── !msg ──────────────────────────────────────────────────────
  if (cmd === "msg") {
    if (!msg.member?.permissions.has(PermissionFlagsBits.ManageMessages))
      return msg.reply("❌ No tenés permisos para usar este comando.");
    const texto = args.join(" ");
    if (!texto) return msg.reply("❌ Uso: `!msg <mensaje>`");
    await msg.delete().catch(() => {});
    await msg.channel.send(texto);
  }

  // ── !say ──────────────────────────────────────────────────────
  if (cmd === "say") {
    if (!msg.member?.permissions.has(PermissionFlagsBits.ManageMessages))
      return msg.reply("❌ Sin permisos.");
    const texto = args.join(" ");
    if (!texto) return;
    await msg.delete().catch(() => {});
    const embed = new EmbedBuilder()
      .setTitle("📋 Normativas del Servidor")
      .setDescription(texto)
      .setColor(0xF5F5DC)
      .setFooter({ text: "Administración" })
      .setTimestamp();
    await msg.channel.send({ embeds: [embed] });
  }

  // ── !limpiar ──────────────────────────────────────────────────
  if (cmd === "limpiar") {
    if (!msg.member?.permissions.has(PermissionFlagsBits.ManageMessages))
      return msg.reply("❌ Sin permisos.");
    const cantidad = Math.min(parseInt(args[0]) || 10, 100);
    const borrados = await msg.channel.bulkDelete(cantidad, true).catch(() => null);
    const embed = new EmbedBuilder()
      .setTitle("🧹 Limpieza de canal")
      .setDescription(`Se eliminaron **${borrados?.size ?? 0}** mensajes.`)
      .setColor(0xFF4444).setTimestamp();
    const m = await msg.channel.send({ embeds: [embed] });
    setTimeout(() => m.delete().catch(() => {}), 4000);
  }

  // ── !info ─────────────────────────────────────────────────────
  if (cmd === "info") {
    const embed = new EmbedBuilder()
      .setTitle("🤖 Información del Bot")
      .setColor(0x5865F2)
      .setThumbnail(client.user.displayAvatarURL())
      .addFields(
        { name: "🌐 Servidores", value: String(client.guilds.cache.size), inline: true },
        { name: "📡 Latencia",   value: `${Math.round(client.ws.ping)}ms`,  inline: true }
      )
      .setTimestamp();
    await msg.reply({ embeds: [embed] });
  }

  // ── !registrarpatente ─────────────────────────────────────────
  if (cmd === "registrarpatente") {
    if (args.length < 3) return msg.reply("Uso: `!registrarpatente <nombre> <patente> <tipo>`");
    const [nom, pat, tip] = args;
    const precios = { sedan: 450, coupe: 450, hatchback: 450, clasico: 450, motocicleta: 300, pickup: 550 };
    const pr = precios[tip.toLowerCase()] ?? 450;
    const d = cargar(FILE.PATENTE);
    d[msg.author.id] = { nombre: nom, patente: pat, tipo: tip, precio: pr };
    guardar(FILE.PATENTE, d);
    const embed = new EmbedBuilder()
      .setTitle("🚘 PATENTE REGISTRADA")
      .setColor(0x1E90FF)
      .addFields(
        { name: "👤 Propietario", value: nom,      inline: true },
        { name: "🔢 Patente",     value: pat,      inline: true },
        { name: "🚗 Tipo",        value: tip,      inline: true },
        { name: "💰 Precio",      value: `$${pr}`, inline: true }
      ).setTimestamp();
    await msg.reply({ embeds: [embed] });
  }

  // ── !verpatente ───────────────────────────────────────────────
  if (cmd === "verpatente") {
    const d = cargar(FILE.PATENTE)[msg.author.id];
    if (!d) return msg.reply("❌ No tenés patente registrada.");
    const embed = new EmbedBuilder()
      .setTitle("🚘 TU PATENTE")
      .setColor(0x1E90FF)
      .addFields(
        { name: "👤 Propietario", value: d.nombre,       inline: true },
        { name: "🔢 Patente",     value: d.patente,      inline: true },
        { name: "🚗 Tipo",        value: d.tipo,         inline: true },
        { name: "💰 Precio",      value: `$${d.precio}`, inline: true }
      ).setTimestamp();
    await msg.reply({ embeds: [embed] });
  }
});

// ══════════════════════════════════════════════════════════════════
//  ⚡  SLASH COMMANDS HANDLER
// ══════════════════════════════════════════════════════════════════
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const { commandName, user, guild } = interaction;

  // ── /estadisticas ─────────────────────────────────────────────
  if (commandName === "estadisticas") {
    const embed = new EmbedBuilder()
      .setTitle(`📊 Estadísticas — ${guild.name}`)
      .setColor(0x5865F2)
      .setThumbnail(guild.iconURL({ dynamic: true }) ?? null)
      .addFields(
        { name: "👥 Miembros", value: `**${guild.memberCount}**`, inline: true },
        { name: "💬 Canales",  value: `Texto: **${guild.channels.cache.filter(c => c.isTextBased()).size}** | Voz: **${guild.channels.cache.filter(c => c.isVoiceBased()).size}**`, inline: true },
        { name: "🎭 Roles",    value: `**${guild.roles.cache.size}**`, inline: true }
      )
      .setFooter({ text: guild.name })
      .setTimestamp();
    return interaction.reply({ embeds: [embed] });
  }

  // ── /perfil ───────────────────────────────────────────────────
  if (commandName === "perfil") {
    const target   = interaction.options.getMember("usuario") ?? interaction.member;
    const member   = target.user ?? target;
    const dni      = cargar(FILE.DNI)[member.id];
    const licencia = cargar(FILE.LICENCIA)[member.id];
    const vehiculo = cargar(FILE.VEHICULO)[member.id];
    const warns    = getWarnData(member.id, guild.id);
    const embed = new EmbedBuilder()
      .setTitle(`👤 Perfil — ${target.nickname ?? member.username}`)
      .setColor(target.displayColor || 0x5865F2)
      .setThumbnail(member.displayAvatarURL({ dynamic: true, size: 256 }))
      .addFields(
        { name: "🆔 Discord ID",    value: `\`${member.id}\``,                                      inline: true },
        { name: "📅 Cuenta creada", value: `<t:${Math.floor(member.createdTimestamp / 1000)}:D>`,   inline: true },
        { name: "📥 En el server",  value: `<t:${Math.floor(target.joinedTimestamp / 1000)}:D>`,    inline: true },
        { name: "🪪 DNI",           value: dni      ? "✅ Registrado"   : "❌ Sin DNI",             inline: true },
        { name: "📋 Licencia",      value: licencia ? "✅ Registrada"   : "❌ Sin licencia",        inline: true },
        { name: "🚗 Vehículo",      value: vehiculo ? "✅ Registrado"   : "❌ Sin vehículo",        inline: true },
        { name: "⚠️ Warns",         value: `**${warns.warns.length}**/15`,                         inline: true }
      )
      .setFooter({ text: `Solicitado por ${user.username}` })
      .setTimestamp();
    return interaction.reply({ embeds: [embed] });
  }

  // ── /roblox ───────────────────────────────────────────────────
  if (commandName === "roblox") {
    await interaction.deferReply();
    const target = interaction.options.getMember("usuario");
    const nombre = target.nickname ?? target.user.username;
    const info   = await getRobloxInfo(nombre);
    if (!info) {
      return interaction.editReply({
        embeds: [new EmbedBuilder()
          .setTitle("🎮 Roblox — No encontrado")
          .setDescription(`No se encontró ninguna cuenta de Roblox para **${nombre}**.`)
          .setColor(0xFF4444)]
      });
    }
    const fechaCreado = info.created ? new Date(info.created).toLocaleDateString("es-AR") : "Desconocida";
    const embed = new EmbedBuilder()
      .setTitle(`🎮 Cuenta de Roblox — ${info.username}`)
      .setColor(0xE8192C)
      .setThumbnail(info.avatarUrl ?? null)
      .setImage(info.avatarUrl ?? null)
      .addFields(
        { name: "👤 Usuario",       value: info.username,        inline: true },
        { name: "🆔 ID Roblox",     value: String(info.id),      inline: true },
        { name: "📅 Cuenta creada", value: fechaCreado,          inline: true }
      )
      .setFooter({ text: "Fuente: Roblox API" })
      .setTimestamp();
    return interaction.editReply({ embeds: [embed] });
  }

  // ════════════════════════════════════════════════════════════
  //  /crear-dni
  // ════════════════════════════════════════════════════════════
  if (commandName === "crear-dni") {
    await interaction.deferReply({ ephemeral: true });

    const fechaNac      = interaction.options.getString("fecha_nacimiento");
    const usuarioRoblox = interaction.options.getString("usuario_roblox");

    if (!validarFecha(fechaNac))
      return interaction.editReply({ content: "❌ Fecha inválida. El formato correcto es **DD/MM/AAAA**." });

    // Obtener avatar Roblox
    const robloxInfo = await getRobloxInfo(usuarioRoblox);
    const avatarUrl  = robloxInfo?.avatarUrl ?? null;

    // Guardar datos
    const datos = cargar(FILE.DNI);
    datos[user.id] = {
      nombre:           interaction.options.getString("nombre"),
      apellido:         interaction.options.getString("apellido"),
      fecha_nacimiento: fechaNac,
      nacionalidad:     interaction.options.getString("nacionalidad"),
      profesion:        interaction.options.getString("profesion"),
      genero:           interaction.options.getString("genero"),
      altura:           interaction.options.getString("altura"),
      peso:             interaction.options.getString("peso"),
      usuario_roblox:   usuarioRoblox,
      avatar_roblox:    avatarUrl,
      fecha_creacion:   new Date().toISOString(),
    };
    guardar(FILE.DNI, datos);
    const d = datos[user.id];

    const embed = new EmbedBuilder()
      .setTitle("🪪  DOCUMENTO NACIONAL DE IDENTIDAD")
      .setColor(0xF1C40F)
      .setDescription(
        "> Tu DNI fue **registrado exitosamente**.\n" +
        "> Para activarlo, debés abonar el trámite a la cuenta indicada.\n" +
        "> Una vez pagado avisá a un **administrador**."
      )
      .setThumbnail(avatarUrl ?? user.displayAvatarURL({ dynamic: true, size: 256 }))
      .setImage(avatarUrl ?? null)
      .addFields(
        { name: "╔══ DATOS PERSONALES ══╗", value: "\u200b", inline: false },
        { name: "👤 Nombre completo", value: `**${d.nombre} ${d.apellido}**`, inline: true  },
        { name: "🎂 Fecha Nac.",      value: d.fecha_nacimiento,              inline: true  },
        { name: "⚧  Género",         value: d.genero,                        inline: true  },
        { name: "🌍 Nacionalidad",    value: d.nacionalidad,                  inline: true  },
        { name: "💼 Profesión",       value: d.profesion,                     inline: true  },
        { name: "📏 Altura",          value: `${d.altura} cm`,                inline: true  },
        { name: "⚖️  Peso",           value: `${d.peso} kg`,                  inline: true  },
        { name: "🎮 Roblox",          value: usuarioRoblox,                   inline: true  },
        { name: "╔══ PAGO DEL TRÁMITE ══╗", value: "\u200b",                 inline: false },
        { name: "💰 Costo",           value: `**$${PRECIO_DNI}**`,            inline: true  },
        { name: "👛 Pagar a",         value: `**${CUENTA_PAGO}**`,            inline: true  },
        { name: "📌 Concepto",        value: `DNI — ${d.nombre} ${d.apellido}`, inline: false }
      )
      .setFooter({ text: "El DNI solo será válido después del pago y aprobación del admin." })
      .setTimestamp();

    return interaction.editReply({ embeds: [embed] });
  }

  // ════════════════════════════════════════════════════════════
  //  /ver-dni
  // ════════════════════════════════════════════════════════════
  if (commandName === "ver-dni") {
    const datos = cargar(FILE.DNI);
    if (!datos[user.id])
      return interaction.reply({ content: "❌ No tenés DNI. Usá `/crear-dni` para crear uno.", ephemeral: true });

    const d         = datos[user.id];
    const avatarUrl = d.avatar_roblox ?? user.displayAvatarURL({ dynamic: true, size: 256 });
    const creacion  = d.fecha_creacion ? formatFecha(d.fecha_creacion) : "—";

    const embed = new EmbedBuilder()
      .setTitle("🪪  DOCUMENTO NACIONAL DE IDENTIDAD")
      .setColor(0x1A5276)
      .setDescription(
        "```\n" +
        "╔════════════════════════════════╗\n" +
        "║   REPÚBLICA — DNI DIGITAL      ║\n" +
        "╚════════════════════════════════╝\n" +
        "```"
      )
      .setThumbnail(avatarUrl)
      .setImage(avatarUrl)
      .addFields(
        { name: "👤 Apellido y Nombre",  value: `**${d.apellido.toUpperCase()}, ${d.nombre}**`, inline: false },
        { name: "🎂 Fecha de Nacimiento",value: d.fecha_nacimiento,                             inline: true  },
        { name: "⚧  Género",            value: d.genero,                                       inline: true  },
        { name: "🌍 Nacionalidad",       value: d.nacionalidad,                                 inline: true  },
        { name: "💼 Profesión",          value: d.profesion,                                    inline: true  },
        { name: "📏 Altura",             value: `${d.altura} cm`,                               inline: true  },
        { name: "⚖️  Peso",              value: `${d.peso} kg`,                                 inline: true  },
        { name: "🎮 Usuario Roblox",     value: d.usuario_roblox ?? "—",                        inline: true  },
        { name: "📅 Fecha de emisión",   value: creacion,                                       inline: true  }
      )
      .setFooter({ text: `ID Discord: ${user.id}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  // ── /eliminar-dni ─────────────────────────────────────────────
  if (commandName === "eliminar-dni") {
    const datos = cargar(FILE.DNI);
    if (!datos[user.id])
      return interaction.reply({ content: "❌ No tenés DNI registrado.", ephemeral: true });
    delete datos[user.id];
    guardar(FILE.DNI, datos);
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle("🗑️ DNI Eliminado")
          .setDescription("Tu DNI fue eliminado del sistema correctamente.")
          .setColor(0xFF4444)
          .setTimestamp()
      ],
      ephemeral: true
    });
  }

  // ════════════════════════════════════════════════════════════
  //  /registrar-vehiculo
  // ════════════════════════════════════════════════════════════
  if (commandName === "registrar-vehiculo") {
    const propietario = interaction.options.getString("propietario");
    const marca       = interaction.options.getString("marca");
    const modelo      = interaction.options.getString("modelo");
    const version     = interaction.options.getString("version");
    const año         = interaction.options.getString("año");
    const patente     = interaction.options.getString("patente").toUpperCase();
    const imagenUrl   = interaction.options.getString("imagen") ?? null;

    const d = cargar(FILE.VEHICULO);
    d[user.id] = { propietario, marca, modelo, version, año, patente, imagen: imagenUrl, fecha_registro: new Date().toISOString() };
    guardar(FILE.VEHICULO, d);

    const embed = new EmbedBuilder()
      .setTitle("🚗  REGISTRO DE VEHÍCULO")
      .setColor(0xF1C40F)
      .setDescription(
        "> Tu vehículo fue **registrado exitosamente**.\n" +
        "> Para activarlo, abonás el trámite a la cuenta indicada.\n" +
        "> Una vez pagado avisá a un **administrador**."
      )
      .addFields(
        { name: "╔══ DATOS DEL VEHÍCULO ══╗", value: "\u200b",  inline: false },
        { name: "👤 Propietario",  value: propietario,           inline: true  },
        { name: "🏷️  Marca",       value: marca,                 inline: true  },
        { name: "🚘 Modelo",       value: modelo,                inline: true  },
        { name: "⚙️  Versión",     value: version,               inline: true  },
        { name: "📅 Año",          value: año,                   inline: true  },
        { name: "🔢 Patente",      value: `\`${patente}\``,      inline: true  },
        { name: "╔══ PAGO DEL TRÁMITE ══╗", value: "\u200b",    inline: false },
        { name: "💰 Costo",        value: `**$${PRECIO_VEHICULO}**`,   inline: true  },
        { name: "👛 Pagar a",      value: `**${CUENTA_PAGO}**`,        inline: true  },
        { name: "📌 Concepto",     value: `Vehículo — ${marca} ${modelo} (${patente})`, inline: false }
      )
      .setFooter({ text: "El registro solo será válido después del pago y aprobación del admin." })
      .setTimestamp();

    if (imagenUrl) embed.setImage(imagenUrl);

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  // ════════════════════════════════════════════════════════════
  //  /ver-vehiculo
  // ════════════════════════════════════════════════════════════
  if (commandName === "ver-vehiculo") {
    const d = cargar(FILE.VEHICULO)[user.id];
    if (!d)
      return interaction.reply({ content: "❌ No tenés vehículo registrado. Usá `/registrar-vehiculo`.", ephemeral: true });

    const embed = new EmbedBuilder()
      .setTitle("🚗  FICHA DEL VEHÍCULO")
      .setColor(0x1A5276)
      .setDescription(
        "```\n" +
        "╔════════════════════════════════╗\n" +
        "║   REGISTRO DE VEHÍCULO         ║\n" +
        "╚════════════════════════════════╝\n" +
        "```"
      )
      .addFields(
        { name: "👤 Propietario", value: d.propietario,         inline: true },
        { name: "🏷️  Marca",      value: d.marca,               inline: true },
        { name: "🚘 Modelo",      value: d.modelo,              inline: true },
        { name: "⚙️  Versión",    value: d.version,             inline: true },
        { name: "📅 Año",         value: d.año,                 inline: true },
        { name: "🔢 Patente",     value: `\`${d.patente}\``,   inline: true },
        { name: "📋 Registrado",  value: formatFecha(d.fecha_registro), inline: true }
      )
      .setFooter({ text: `Propietario: ${user.username}` })
      .setTimestamp();

    if (d.imagen) embed.setImage(d.imagen);

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  // ════════════════════════════════════════════════════════════
  //  /emitir-licencia  → crea ticket de examen teórico
  // ════════════════════════════════════════════════════════════
  if (commandName === "emitir-licencia") {
    await interaction.deferReply({ ephemeral: true });

    const fechaNac      = interaction.options.getString("fecha_nacimiento");
    const duracion      = interaction.options.getString("duracion");
    const usuarioRoblox = interaction.options.getString("usuario_roblox");

    if (!validarFecha(fechaNac))
      return interaction.editReply({ content: "❌ Fecha inválida. El formato correcto es **DD/MM/AAAA**." });

    // Avatar Roblox
    const robloxInfo = await getRobloxInfo(usuarioRoblox);
    const avatarUrl  = robloxInfo?.avatarUrl ?? null;

    // Guardar solicitud (estado pendiente)
    const datos = cargar(FILE.LICENCIA);
    datos[user.id] = {
      nombre:           interaction.options.getString("nombre"),
      apellido:         interaction.options.getString("apellido"),
      fecha_nacimiento: fechaNac,
      grupo_sanguineo:  interaction.options.getString("grupo_sanguineo"),
      nacionalidad:     interaction.options.getString("nacionalidad"),
      peso:             interaction.options.getString("peso"),
      altura:           interaction.options.getString("altura"),
      duracion:         duracion,
      precio:           PRECIO_LICENCIA[duracion],
      usuario_roblox:   usuarioRoblox,
      avatar_roblox:    avatarUrl,
      estado:           "pendiente_examen",
      fecha_solicitud:  new Date().toISOString(),
    };
    guardar(FILE.LICENCIA, datos);
    const l = datos[user.id];

    // Crear canal ticket
    const ticketNombre = `lic-${user.username.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
    let ticketChannel;
    try {
      ticketChannel = await guild.channels.create({
        name: ticketNombre,
        type: ChannelType.GuildText,
        permissionOverwrites: [
          { id: guild.roles.everyone,       deny:  [PermissionsBitField.Flags.ViewChannel] },
          { id: user.id,                    allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
        ],
      });
    } catch (e) {
      console.error(e);
      return interaction.editReply({ content: "❌ No pude crear el canal de ticket. El bot necesita permisos de **Gestionar Canales**." });
    }

    // Guardar referencia del ticket
    const tickets = cargar(FILE.TICKETS);
    tickets[user.id] = { channelId: ticketChannel.id, tipo: "licencia" };
    guardar(FILE.TICKETS, tickets);

    // Embed del ticket
    const embedTicket = new EmbedBuilder()
      .setTitle("📋  SOLICITUD DE LICENCIA DE CONDUCIR")
      .setColor(0x1A5276)
      .setDescription(
        `Hola ${user} ✋\n\n` +
        "Tu solicitud fue recibida. Un **examinador** llegará a este canal para realizarte el **examen teórico** de manejo.\n\n" +
        "⏳ Por favor permanecé atento. No cierres este ticket hasta que el trámite esté completo.\n" +
        "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
      )
      .setThumbnail(avatarUrl ?? user.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: "╔══ DATOS DEL SOLICITANTE ══╗", value: "\u200b",      inline: false },
        { name: "👤 Nombre",          value: `**${l.nombre} ${l.apellido}**`, inline: true  },
        { name: "🎂 Fecha Nac.",      value: l.fecha_nacimiento,              inline: true  },
        { name: "🩸 Grupo Sanguíneo", value: l.grupo_sanguineo,               inline: true  },
        { name: "🌍 Nacionalidad",    value: l.nacionalidad,                  inline: true  },
        { name: "⚖️  Peso",           value: `${l.peso} kg`,                  inline: true  },
        { name: "📏 Altura",          value: `${l.altura} cm`,                inline: true  },
        { name: "🎮 Roblox",          value: usuarioRoblox,                   inline: true  },
        { name: "⏳ Duración elegida",value: `**${duracion}**`,               inline: true  },
        { name: "╔══ PAGO ══╗",       value: "\u200b",                        inline: false },
        { name: "💰 Precio",          value: `**$${l.precio}**`,              inline: true  },
        { name: "👛 Pagar a",         value: `**${CUENTA_PAGO}**`,            inline: true  },
        { name: "📌 Concepto",        value: `Licencia ${duracion} — ${l.nombre} ${l.apellido}`, inline: false }
      )
      .setFooter({ text: "Esperá al examinador en este canal." })
      .setTimestamp();

    const btnCerrar = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`cerrar_ticket_${user.id}`)
        .setLabel("🔒 Cerrar ticket")
        .setStyle(ButtonStyle.Danger)
    );

    await ticketChannel.send({ content: `${user}`, embeds: [embedTicket], components: [btnCerrar] });

    return interaction.editReply({
      content: `✅ Ticket creado → ${ticketChannel}\n📋 Esperá al examinador para el examen teórico.`
    });
  }

  // ════════════════════════════════════════════════════════════
  //  /ver-licencia
  // ════════════════════════════════════════════════════════════
  if (commandName === "ver-licencia") {
    const datos = cargar(FILE.LICENCIA);
    if (!datos[user.id])
      return interaction.reply({ content: "❌ No tenés licencia. Usá `/emitir-licencia` para solicitarla.", ephemeral: true });

    const l         = datos[user.id];
    const avatarUrl = l.avatar_roblox ?? user.displayAvatarURL({ dynamic: true, size: 256 });
    const fe        = l.fecha_emision      ? formatFecha(l.fecha_emision)      : "Pendiente";
    const fv        = l.fecha_vencimiento  ? formatFecha(l.fecha_vencimiento)  : "Pendiente";
    const estado    = l.estado === "activa" ? "✅ Activa" : "⏳ Pendiente de examen";
    const color     = l.estado === "activa" ? 0x1A5276 : 0xF1C40F;

    const embed = new EmbedBuilder()
      .setTitle("🪪  LICENCIA DE CONDUCIR")
      .setColor(color)
      .setDescription(
        "```\n" +
        "╔════════════════════════════════╗\n" +
        "║   LICENCIA DE CONDUCIR         ║\n" +
        "╚════════════════════════════════╝\n" +
        "```"
      )
      .setThumbnail(avatarUrl)
      .setImage(avatarUrl)
      .addFields(
        { name: "👤 Apellido y Nombre",  value: `**${l.apellido.toUpperCase()}, ${l.nombre}**`, inline: false },
        { name: "🎂 Fecha Nac.",         value: l.fecha_nacimiento,                             inline: true  },
        { name: "🩸 Grupo Sanguíneo",    value: l.grupo_sanguineo,                              inline: true  },
        { name: "🌍 Nacionalidad",       value: l.nacionalidad,                                 inline: true  },
        { name: "⚖️  Peso",              value: `${l.peso} kg`,                                 inline: true  },
        { name: "📏 Altura",             value: `${l.altura} cm`,                               inline: true  },
        { name: "🎮 Roblox",             value: l.usuario_roblox ?? "—",                        inline: true  },
        { name: "⏳ Duración",           value: l.duracion,                                     inline: true  },
        { name: "📅 Emisión",            value: fe,                                             inline: true  },
        { name: "📅 Vencimiento",        value: fv,                                             inline: true  },
        { name: "📌 Estado",             value: estado,                                         inline: true  }
      )
      .setFooter({ text: `ID: ${user.id}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  // ── /eliminar-licencia ────────────────────────────────────────
  if (commandName === "eliminar-licencia") {
    const datos = cargar(FILE.LICENCIA);
    if (!datos[user.id])
      return interaction.reply({ content: "❌ No tenés licencia registrada.", ephemeral: true });
    delete datos[user.id];
    guardar(FILE.LICENCIA, datos);
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle("🗑️ Licencia Eliminada")
          .setDescription("Tu licencia fue eliminada del sistema.")
          .setColor(0xFF4444).setTimestamp()
      ],
      ephemeral: true
    });
  }

  // ── /warns ────────────────────────────────────────────────────
  if (commandName === "warns") {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator))
      return interaction.reply({ content: "❌ Sin permisos de administrador.", ephemeral: true });
    const target = interaction.options.getMember("usuario") ?? interaction.member;
    const wd = getWarnData(target.user.id, guild.id);
    const embed = new EmbedBuilder()
      .setTitle(`⚠️ Advertencias — ${target.user.username}`)
      .setColor(0xFFA500)
      .setThumbnail(target.user.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: "📊 Total",   value: `**${wd.warns.length}**/15`,         inline: true  },
        { name: "📌 Estado",  value: wd.banned ? "🚫 Baneado" : "✅ Activo", inline: true },
        { name: "📋 Historial", value: wd.warns.length > 0 ? wd.warns.map((w, i) => `\`${i+1}.\` ${w.razon}`).join("\n") : "Sin advertencias.", inline: false }
      )
      .setTimestamp();
    return interaction.reply({ embeds: [embed] });
  }

  // ── /ban ──────────────────────────────────────────────────────
  if (commandName === "ban") {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator))
      return interaction.reply({ content: "❌ Sin permisos de administrador.", ephemeral: true });
    const target = interaction.options.getMember("usuario");
    const razon  = interaction.options.getString("razon") ?? "Sin razón especificada";
    await target.ban({ reason: razon });
    const embed = new EmbedBuilder()
      .setTitle("🔨 USUARIO BANEADO")
      .setColor(0xFF0000)
      .setThumbnail(target.user.displayAvatarURL({ dynamic: true }))
      .addFields(
        { name: "👤 Usuario", value: target.user.tag, inline: true },
        { name: "🆔 ID",      value: target.user.id,  inline: true },
        { name: "📝 Razón",   value: razon,            inline: false }
      )
      .setFooter({ text: `Baneado por ${user.username}` })
      .setTimestamp();
    return interaction.reply({ embeds: [embed] });
  }

  // ── /crearformulario ──────────────────────────────────────────
  if (commandName === "crearformulario") {
    if (user.id !== DUENO_ID)
      return interaction.reply({ content: "❌ Solo el dueño puede usar este comando.", ephemeral: true });
    const nombre   = interaction.options.getString("nombre");
    const cantidad = interaction.options.getInteger("cantidad");
    if (cantidad < 1 || cantidad > 10)
      return interaction.reply({ content: "❌ La cantidad debe ser entre 1 y 10.", ephemeral: true });
    const preguntas = [];
    const filter = m => m.author.id === user.id && m.channel.id === interaction.channel.id;
    await interaction.reply(`📝 Escribe la pregunta 1:`);
    try {
      for (let i = 1; i <= cantidad; i++) {
        if (i > 1) await interaction.followUp(`📝 Escribe la pregunta ${i}:`);
        const col = await interaction.channel.awaitMessages({ filter, max: 1, time: 60_000, errors: ["time"] });
        preguntas.push(col.first().content);
      }
      const datos = cargar(FILE.FORMULARIOS);
      datos[user.id] = { nombre, preguntas, creado: new Date().toLocaleString("es-AR") };
      guardar(FILE.FORMULARIOS, datos);
      await interaction.followUp({ content: `✅ Formulario **${nombre}** creado con **${cantidad}** preguntas.`, ephemeral: true });
    } catch {
      await interaction.followUp({ content: "❌ Tiempo agotado.", ephemeral: true });
    }
  }

  // ── /borrarformulario ─────────────────────────────────────────
  if (commandName === "borrarformulario") {
    if (user.id !== DUENO_ID)
      return interaction.reply({ content: "❌ Solo el dueño puede usar este comando.", ephemeral: true });
    const datos = cargar(FILE.FORMULARIOS);
    if (!datos[user.id])
      return interaction.reply({ content: "❌ No tenés formularios creados.", ephemeral: true });
    const nombre = datos[user.id].nombre;
    delete datos[user.id];
    guardar(FILE.FORMULARIOS, datos);
    return interaction.reply({ content: `✅ Formulario **${nombre}** eliminado.`, ephemeral: true });
  }

  // ── /verrespuestas ────────────────────────────────────────────
  if (commandName === "verrespuestas") {
    if (user.id !== DUENO_ID)
      return interaction.reply({ content: "❌ Solo el dueño puede usar este comando.", ephemeral: true });
    const datos = cargar(FILE.RESPUESTAS);
    if (!datos[user.id])
      return interaction.reply({ content: "❌ No tenés respuestas registradas.", ephemeral: true });
    const resp = datos[user.id];
    const embed = new EmbedBuilder()
      .setTitle(`📨 Respuesta — ${resp.para}`)
      .setColor(0x5865F2)
      .addFields(
        { name: "📋 Formulario", value: resp.formulario, inline: true },
        { name: "📅 Fecha",      value: resp.fecha,      inline: true },
        ...resp.respuestas.map((r, i) => ({ name: `Respuesta ${i + 1}`, value: r, inline: false }))
      )
      .setTimestamp();
    return interaction.reply({ embeds: [embed], ephemeral: true });
  }
});

// ══════════════════════════════════════════════════════════════════
//  🔘  BOTÓN — Cerrar ticket
// ══════════════════════════════════════════════════════════════════
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isButton()) return;
  if (!interaction.customId.startsWith("cerrar_ticket_")) return;

  const solicitanteId = interaction.customId.replace("cerrar_ticket_", "");
  const esAdmin = interaction.memberPermissions.has(PermissionFlagsBits.Administrator);

  if (interaction.user.id !== solicitanteId && !esAdmin)
    return interaction.reply({ content: "❌ Solo vos o un administrador pueden cerrar este ticket.", ephemeral: true });

  const embed = new EmbedBuilder()
    .setTitle("🔒 Ticket cerrado")
    .setDescription("Este canal se eliminará en **5 segundos**.")
    .setColor(0xFF4444);

  await interaction.reply({ embeds: [embed] });

  setTimeout(async () => {
    await interaction.channel.delete().catch(() => {});
    const tickets = cargar(FILE.TICKETS);
    delete tickets[solicitanteId];
    guardar(FILE.TICKETS, tickets);
  }, 5000);
});

// ══════════════════════════════════════════════════════════════════
//  🌐  KEEP-ALIVE para Render
// ══════════════════════════════════════════════════════════════════
const http = require("http");
http.createServer((_, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Bot activo ✅");
}).listen(process.env.PORT || 3000, () => {
  console.log(`🌐 Keep-alive activo en puerto ${process.env.PORT || 3000}`);
});

// ══════════════════════════════════════════════════════════════════
//  🔐  LOGIN
// ══════════════════════════════════════════════════════════════════
client.login(process.env.TOKEN);
