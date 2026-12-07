import { Bot, Context, InlineKeyboard } from "grammy";
import { getAppUrl, isConfigured } from "@/lib/config/env";
import { submitPayment } from "@/lib/payments/service";
import { MAX_PAYMENT_IMAGE_BYTES } from "@/lib/payments/validation";
import { canShowTelegramMenu } from "@/lib/telegram/access-policy";
import {
  currentBillingPeriod,
  acceptTelegramInvitation,
  ensureTelegramUser,
  finishTelegramFlow,
  getTelegramAccess,
  getTelegramAccessRestrictionMessage,
  getActiveTelegramFlow,
  getTelegramAuthorizedAthletes,
  getTelegramPaymentAthletes,
  getTelegramAcademies,
  startPaymentFlow,
  updateTelegramFlow,
} from "@/lib/telegram/flow";

let bot: Bot | undefined;

type TelegramActor = {
  telegramUserId: string;
  chatId: string;
  fullName: string;
};

function getActor(ctx: Context): TelegramActor | null {
  if (!ctx.from || !ctx.chat) {
    return null;
  }

  return {
    telegramUserId: String(ctx.from.id),
    chatId: String(ctx.chat.id),
    fullName:
      [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ") || "Usuario de Telegram",
  };
}

type MenuAccess = {
  platformRole?: string | null;
  academyRoles?: string[];
};

function homeKeyboard(access: MenuAccess = {}) {
  const academyRoles = access.academyRoles ?? [];
  const hasGuardianAccess =
    academyRoles.includes("guardian") || (academyRoles.length === 0 && !access.platformRole);
  const hasAthleteAccess = academyRoles.includes("athlete");
  const hasFamilyPortalAccess = hasGuardianAccess || hasAthleteAccess;
  const hasAttendanceAccess = academyRoles.some((role) =>
    ["academy_owner", "academy_admin"].includes(role),
  );
  const hasFinanceAccess = academyRoles.some((role) =>
    ["academy_owner", "academy_admin", "finance"].includes(role),
  );
  const hasPlatformAccess = ["platform_owner", "platform_admin"].includes(access.platformRole ?? "");
  const keyboard = new InlineKeyboard();

  if (hasFamilyPortalAccess) {
    keyboard
      .text("Registrar pago", "menu:payment")
      .text(hasAthleteAccess && !hasGuardianAccess ? "Mi perfil" : "Mis hijos", "menu:children")
      .row();
    keyboard.text("Mis clases", "menu:schedule").text("Estado de cuenta", "menu:balance").row();
  }
  if (hasAttendanceAccess) {
    keyboard.text("Pasar asistencia", "menu:attendance");
  }
  if (hasFinanceAccess) {
    keyboard.text("Cobranzas", "menu:collections");
  }
  if (hasAttendanceAccess || hasFinanceAccess) {
    keyboard.row();
  }
  if (hasPlatformAccess) {
    keyboard.text("Control de plataforma", "menu:platform").row();
  }
  keyboard.text("Abrir portal", "menu:portal");
  return keyboard;
}

function cancelKeyboard() {
  return new InlineKeyboard().text("Cancelar", "payment:cancel");
}

function paymentMethodKeyboard() {
  return new InlineKeyboard()
    .text("Yape", "payment:method:yape")
    .text("Plin", "payment:method:plin")
    .row()
    .text("Cancelar", "payment:cancel");
}

function amountKeyboard(defaultAmount: string) {
  return new InlineKeyboard()
    .text(`Usar S/ ${defaultAmount}`, "payment:amount:default")
    .text("Otro monto", "payment:amount:other")
    .row()
    .text("Cancelar", "payment:cancel");
}

function portalUrl() {
  return new URL("/portal", getAppUrl()).toString();
}

function portalKeyboard() {
  const appUrl = getAppUrl();

  if (appUrl.startsWith("https://")) {
    return {
      inline_keyboard: [[
        {
          text: "Abrir portal",
          web_app: { url: portalUrl() },
        },
      ]],
    };
  }

  return new InlineKeyboard().url("Abrir portal", portalUrl());
}

async function configureChatMenu(ctx: Context) {
  if (!ctx.chat || ctx.chat.type !== "private") {
    return;
  }

  if (getAppUrl().startsWith("https://")) {
    await ctx.api.setChatMenuButton({
      chat_id: ctx.chat.id,
      menu_button: {
        type: "web_app",
        text: "Abrir Cracks-Bot",
        web_app: { url: portalUrl() },
      },
    });
    return;
  }

  // Telegram no acepta localhost como Web App; usamos el menú de comandos para desarrollo.
  await ctx.api.setChatMenuButton({
    chat_id: ctx.chat.id,
    menu_button: { type: "commands" },
  });
}

async function configureUnlinkedChatMenu(ctx: Context) {
  if (!ctx.chat || ctx.chat.type !== "private") {
    return;
  }

  // Keep Telegram's built-in commands menu, but do not leave a direct Mini App launcher
  // on a chat whose user has no academy/platform access.
  try {
    await ctx.api.setChatMenuButton({
      chat_id: ctx.chat.id,
      menu_button: { type: "commands" },
    });
  } catch {
    console.error("Could not reset the Telegram Mini App menu button for an unlinked chat.");
  }
}

function invitationPrompt(fullName: string) {
  return `Hola ${fullName}. Tu Telegram todavía no está vinculado a una academia. Pide al administrador que te envíe una invitación.`;
}

async function accessUnavailableMessage(
  actor: TelegramActor,
  fallback: string,
  academyId?: string,
) {
  return (
    (await getTelegramAccessRestrictionMessage(actor.telegramUserId, academyId)) ?? fallback
  );
}

async function showCurrentTelegramHome(
  ctx: Context,
  actor: TelegramActor,
  greeting: string,
) {
  const user = await ensureTelegramUser(actor);
  const access = await getTelegramAccess(actor.telegramUserId);
  if (!canShowTelegramMenu(access)) {
    await configureUnlinkedChatMenu(ctx);
    await ctx.reply(
      await accessUnavailableMessage(actor, invitationPrompt(user.fullName)),
    );
    return;
  }

  await configureChatMenu(ctx);
  await showHome(ctx, greeting, {
    platformRole: access.platformRole,
    academyRoles: access.academies.map((academy) => academy.role),
  });
}

async function requireTelegramMenuAccess(ctx: Context) {
  const actor = getActor(ctx);
  if (!actor) return false;

  const access = await getTelegramAccess(actor.telegramUserId);
  if (canShowTelegramMenu(access)) return true;

  const user = await ensureTelegramUser(actor);
  await configureUnlinkedChatMenu(ctx);
  await ctx.reply(await accessUnavailableMessage(actor, invitationPrompt(user.fullName)));
  return false;
}

async function showHome(ctx: Context, greeting = "¿Qué deseas hacer?", access?: MenuAccess) {
  await ctx.reply(greeting, { reply_markup: homeKeyboard(access) });
}

async function showAcademyPicker(
  ctx: Context,
  flowId: string,
  academies: Awaited<ReturnType<typeof getTelegramAcademies>>,
) {
  const keyboard = new InlineKeyboard();

  for (const academy of academies) {
    keyboard.text(academy.displayName, `payment:academy:${academy.academyId}`).row();
  }

  keyboard.text("Cancelar", "payment:cancel");
  await updateTelegramFlow(flowId, { step: "select_academy" });
  await ctx.reply("Tienes más de una academia vinculada. ¿Dónde deseas registrar el pago?", {
    reply_markup: keyboard,
  });
}

async function requireTelegramAcademyAccess(
  ctx: Context,
  actor: TelegramActor,
  academyId: string,
  fallback: string,
) {
  const academies = await getTelegramAcademies(actor.telegramUserId);
  if (academies.some((academy) => academy.academyId === academyId)) return true;

  await ctx.reply(await accessUnavailableMessage(actor, fallback, academyId));
  return false;
}

async function showPaymentMethod(ctx: Context, subjectName: string, isSelf = false) {
  await ctx.reply(
    `Registrarás el pago de ${isSelf ? "tu perfil" : subjectName}. ¿Qué medio utilizaste?`,
    {
    reply_markup: paymentMethodKeyboard(),
    },
  );
}

async function showAmount(ctx: Context, amount: string) {
  await ctx.reply("¿Cuál es el monto que aparece en el voucher?", {
    reply_markup: amountKeyboard(amount),
  });
}

async function selectPaymentProfile(
  ctx: Context,
  flowId: string,
  paymentAthlete: Awaited<ReturnType<typeof getTelegramPaymentAthletes>>[number],
) {
  if (paymentAthlete.outstandingCharges.length === 1) {
    await updateTelegramFlow(flowId, {
      guardianProfileId: paymentAthlete.guardianProfileId,
      athleteId: paymentAthlete.athleteId,
      billingPeriod: paymentAthlete.outstandingCharges[0].billingPeriod,
      step: "select_payment_method",
    });
    await showPaymentMethod(ctx, `${paymentAthlete.firstName} ${paymentAthlete.lastName}`, paymentAthlete.isSelf);
    return;
  }

  const keyboard = new InlineKeyboard();
  for (const charge of paymentAthlete.outstandingCharges) {
    keyboard.text(`${charge.billingPeriod} · S/ ${charge.balance.toFixed(2)}`, `payment:period:${charge.billingPeriod}`).row();
  }
  keyboard.text("Cancelar", "payment:cancel");
  await updateTelegramFlow(flowId, {
    guardianProfileId: paymentAthlete.guardianProfileId,
    athleteId: paymentAthlete.athleteId,
    step: "select_billing_period",
  });
  await ctx.reply("Elige el periodo pendiente que deseas pagar:", { reply_markup: keyboard });
}

async function showVoucherPrompt(
  ctx: Context,
  subjectName: string,
  isSelf: boolean,
  method: "yape" | "plin",
  amount: string,
) {
  await ctx.reply(
    [
      `Listo. Envía ahora la foto del voucher de ${method.toUpperCase()}.`,
      `${isSelf ? "Perfil" : "Alumno"}: ${subjectName}`,
      `Monto declarado: S/ ${amount}`,
      "Puedes enviar una foto o un archivo de imagen. El flujo caduca en 20 minutos.",
    ].join("\n"),
    { reply_markup: cancelKeyboard() },
  );
}

async function preparePaymentForAcademy(
  ctx: Context,
  actor: TelegramActor,
  flowId: string,
  academyId: string,
  userId: string,
) {
  const paymentAthletes = await getTelegramPaymentAthletes(actor.telegramUserId, academyId);
  const authorizedAthletes = await getTelegramAuthorizedAthletes(actor.telegramUserId, academyId);

  if (paymentAthletes.length === 0) {
    await finishTelegramFlow(flowId, "cancelled");
    const restriction = await getTelegramAccessRestrictionMessage(
      actor.telegramUserId,
      academyId,
    );
    if (restriction) {
      await ctx.reply(restriction);
    } else {
      await ctx.reply(
        authorizedAthletes.length
          ? "No hay saldos pendientes para tus perfiles en esta academia. El estado de cuenta sigue disponible en el portal."
          : "No encontramos tu perfil ni alumnos vinculados en esta academia. Pide al administrador que revise tu registro.",
        { reply_markup: homeKeyboard() },
      );
    }
    return;
  }

  if (paymentAthletes.length === 1) {
    await updateTelegramFlow(flowId, { academyId, userId });
    await selectPaymentProfile(ctx, flowId, paymentAthletes[0]);
    return;
  }

  const keyboard = new InlineKeyboard();
  for (const paymentAthlete of paymentAthletes) {
    keyboard
      .text(
        paymentAthlete.isSelf
          ? `Mi perfil · ${paymentAthlete.firstName} ${paymentAthlete.lastName}`
          : `${paymentAthlete.firstName} ${paymentAthlete.lastName}`,
        `payment:athlete:${paymentAthlete.athleteId}`,
      )
      .row();
  }
  keyboard.text("Cancelar", "payment:cancel");
  await updateTelegramFlow(flowId, { academyId, userId, step: "select_athlete" });
  await ctx.reply("¿Para quién deseas registrar el pago?", { reply_markup: keyboard });
}

function parseAmount(value: string) {
  const normalized = value.replace(/[^0-9,.]/g, "").replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

async function downloadTelegramFile(instance: Bot, fileId: string, fallbackMimeType: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN is not configured.");
  }

  const file = await instance.api.getFile(fileId);
  if (!file.file_path) {
    throw new Error("Telegram did not return a file path.");
  }

  const response = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
  if (!response.ok) {
    throw new Error(`Telegram file download failed with ${response.status}.`);
  }

  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > MAX_PAYMENT_IMAGE_BYTES) {
    throw new Error("PAYMENT_IMAGE_SIZE_INVALID");
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > MAX_PAYMENT_IMAGE_BYTES) {
    throw new Error("PAYMENT_IMAGE_SIZE_INVALID");
  }
  return {
    bytes,
    mimeType: fallbackMimeType || "image/jpeg",
  };
}

async function persistVoucherFromTelegram(
  instance: Bot,
  ctx: Context,
  flow: Awaited<ReturnType<typeof getActiveTelegramFlow>>,
  fileId: string,
  mimeType: string,
) {
  if (
    !flow?.academyId ||
    !flow.athleteId ||
    !flow.paymentMethod ||
    !flow.declaredAmount
  ) {
    await ctx.reply("Falta completar algunos datos del pago. Pulsa Registrar pago para empezar de nuevo.", {
      reply_markup: homeKeyboard(),
    });
    return;
  }

  const billingPeriod = flow.billingPeriod ?? currentBillingPeriod();
  const paymentAthlete = (await getTelegramPaymentAthletes(flow.telegramUserId, flow.academyId))
    .find((athlete) => athlete.athleteId === flow.athleteId);
  const openCharge = paymentAthlete?.outstandingCharges.find((charge) => charge.billingPeriod === billingPeriod);
  if (!paymentAthlete || !openCharge) {
    await finishTelegramFlow(flow.id, "cancelled");
    await ctx.reply("El vínculo familiar o el saldo de este atleta ya no está disponible. No guardé el comprobante; consulta a la academia.", {
      reply_markup: homeKeyboard(),
    });
    return;
  }
  if (Math.round(Number(flow.declaredAmount) * 100) > Math.round(openCharge.balance * 100)) {
    await ctx.reply(`El saldo pendiente de ${billingPeriod} cambió. El máximo ahora es S/ ${openCharge.balance.toFixed(2)}. Inicia nuevamente el registro de pago.`, {
      reply_markup: homeKeyboard(),
    });
    await finishTelegramFlow(flow.id, "cancelled");
    return;
  }

  const downloaded = await downloadTelegramFile(instance, fileId, mimeType);

  await updateTelegramFlow(flow.id, {
    step: "confirming_voucher",
    telegramFileId: fileId,
    telegramFileMimeType: mimeType,
  });

  try {
    const result = await submitPayment({
      academyId: flow.academyId,
      athleteId: flow.athleteId,
      guardianProfileId: flow.guardianProfileId ?? null,
      billingPeriod,
      declaredAmount: Number(flow.declaredAmount),
      method: flow.paymentMethod,
      uploadedByUserId: flow.userId,
      telegramUserId: flow.telegramUserId,
      bytes: downloaded.bytes,
      mimeType: downloaded.mimeType,
      originalFilename: `telegram-${fileId}`,
      source: "telegram",
    });
    await finishTelegramFlow(flow.id, "completed");
    await ctx.reply(
      result.autoApplied
        ? "Voucher recibido, validado y aplicado automáticamente a tu estado de cuenta."
        : result.status === "rejected"
          ? `Recibimos el voucher, pero no se pudo registrar: ${result.reason ?? "revisa la información enviada."}`
          : result.status === "pending_review"
            ? "Voucher recibido. La validación automática no estuvo disponible; la academia lo revisará manualmente."
            : "Voucher recibido. Quedó pendiente de revisión por la academia.",
      { reply_markup: homeKeyboard() },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "PAYMENT_ACCESS_REVOKED") {
      await finishTelegramFlow(flow.id, "cancelled");
      await ctx.reply("Tu acceso o vínculo familiar ya no está activo. No se guardó el comprobante; consulta a la academia.", {
        reply_markup: homeKeyboard(),
      });
      return;
    }
    if (error instanceof Error && error.message === "ACADEMY_NOT_OPERATIONAL") {
      await finishTelegramFlow(flow.id, "cancelled");
      await ctx.reply("La academia está suspendida o archivada. No se guardó el comprobante.", {
        reply_markup: homeKeyboard(),
      });
      return;
    }
    await updateTelegramFlow(flow.id, { step: "awaiting_voucher" });
    throw error;
  }
}

function registerHandlers(instance: Bot) {
  instance.command("start", async (ctx) => {
    const actor = getActor(ctx);
    if (!actor) return;

    try {
      const user = await ensureTelegramUser(actor);
      const invitationToken = typeof ctx.match === "string" ? ctx.match.trim() : "";
      const invitation = invitationToken
        ? await acceptTelegramInvitation({
            token: invitationToken,
            telegramUserId: actor.telegramUserId,
            chatId: actor.chatId,
            fullName: actor.fullName,
          })
        : null;
      const access = await getTelegramAccess(actor.telegramUserId);

      if (!canShowTelegramMenu(access)) {
        await configureUnlinkedChatMenu(ctx);
        await ctx.reply(await accessUnavailableMessage(actor, invitationPrompt(user.fullName)));
        return;
      }

      await configureChatMenu(ctx);

      await showHome(
        ctx,
        invitation
          ? `Listo: quedaste vinculado a ${invitation.academyName}. ¿Qué deseas hacer?`
          : `Hola ${user.fullName}. Tu cuenta está lista. ¿Qué deseas hacer?`,
        {
        platformRole: access.platformRole,
        academyRoles: access.academies.map((academy) => academy.role),
        },
      );
    } catch (error) {
      console.error("Telegram start failed", error);
      await ctx.reply("No pude cargar tu cuenta ahora. Intenta nuevamente en unos segundos.");
    }
  });

  // Slash commands remain as a compatibility fallback; the normal path is the visual menu.
  instance.command(["asistencia", "deudas", "menu"], async (ctx) => {
    const actor = getActor(ctx);
    if (!actor) return;

    try {
      const user = await ensureTelegramUser(actor);
      const access = await getTelegramAccess(actor.telegramUserId);
      if (!canShowTelegramMenu(access)) {
        await configureUnlinkedChatMenu(ctx);
        await ctx.reply(await accessUnavailableMessage(actor, invitationPrompt(user.fullName)));
        return;
      }

      await configureChatMenu(ctx);
      await showHome(ctx, "¿Qué deseas hacer?", {
        platformRole: access.platformRole,
        academyRoles: access.academies.map((academy) => academy.role),
      });
    } catch (error) {
      console.error("Loading Telegram menu failed", error);
      await ctx.reply("No pude cargar tu menú ahora. Intenta nuevamente en unos segundos.");
    }
  });

  instance.callbackQuery("menu:payment", async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    if (!actor) return;

    try {
      const user = await ensureTelegramUser(actor);
      const academies = await getTelegramAcademies(actor.telegramUserId);
      if (academies.length === 0) {
        await ctx.reply(
          await accessUnavailableMessage(actor, invitationPrompt(user.fullName)),
        );
        return;
      }

      const flow = await startPaymentFlow({
        telegramUserId: actor.telegramUserId,
        chatId: actor.chatId,
        userId: user.id,
      });

      if (academies.length > 1) {
        await showAcademyPicker(ctx, flow.id, academies);
        return;
      }

      await preparePaymentForAcademy(ctx, actor, flow.id, academies[0].academyId, academies[0].userId);
    } catch (error) {
      console.error("Starting Telegram payment flow failed", error);
      await ctx.reply("No pude iniciar el registro del pago. Intenta nuevamente.");
    }
  });

  instance.callbackQuery(/^payment:academy:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    const academyId = ctx.match[1];
    if (!actor) return;

    try {
      const flow = await getActiveTelegramFlow(actor);
      if (!flow || flow.step !== "select_academy") {
        await ctx.reply("Este flujo ya expiró. Pulsa Registrar pago para comenzar otra vez.");
        return;
      }
      const academies = await getTelegramAcademies(actor.telegramUserId);
      const academy = academies.find((item) => item.academyId === academyId);
      if (!academy) {
        await ctx.reply(
          await accessUnavailableMessage(actor, "No tienes acceso a esa academia.", academyId),
        );
        return;
      }
      await preparePaymentForAcademy(ctx, actor, flow.id, academyId, academy.userId);
    } catch (error) {
      console.error("Selecting Telegram academy failed", error);
      await ctx.reply("No pude seleccionar la academia. Intenta nuevamente.");
    }
  });

  instance.callbackQuery(/^payment:athlete:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    const athleteId = ctx.match[1];
    if (!actor) return;

    try {
      const flow = await getActiveTelegramFlow(actor);
      if (!flow?.academyId || flow.step !== "select_athlete") {
        await ctx.reply("Este flujo ya expiró. Pulsa Registrar pago para comenzar otra vez.");
        return;
      }
      if (!(await requireTelegramAcademyAccess(
        ctx,
        actor,
        flow.academyId,
        "No tienes acceso a esa academia.",
      ))) return;
      const paymentAthletes = await getTelegramPaymentAthletes(
        actor.telegramUserId,
        flow.academyId,
      );
      const paymentAthlete = paymentAthletes.find((item) => item.athleteId === athleteId);
      if (!paymentAthlete) {
        await ctx.reply(
          await accessUnavailableMessage(
            actor,
            "Ese perfil no está vinculado a tu cuenta.",
            flow.academyId,
          ),
        );
        return;
      }
      await selectPaymentProfile(ctx, flow.id, paymentAthlete);
    } catch (error) {
      console.error("Selecting Telegram athlete failed", error);
      await ctx.reply("No pude seleccionar al alumno. Intenta nuevamente.");
    }
  });

  instance.callbackQuery(/^payment:period:(\d{4}-(?:0[1-9]|1[0-2]))$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    const billingPeriod = ctx.match[1];
    if (!actor) return;
    try {
      const flow = await getActiveTelegramFlow(actor);
      if (!flow?.academyId || !flow.athleteId || flow.step !== "select_billing_period") {
        await ctx.reply("Este flujo ya expiró. Pulsa Registrar pago para comenzar otra vez.");
        return;
      }
      if (!(await requireTelegramAcademyAccess(ctx, actor, flow.academyId, "No tienes acceso a esa academia."))) return;
      const paymentAthlete = (await getTelegramPaymentAthletes(actor.telegramUserId, flow.academyId)).find((item) => item.athleteId === flow.athleteId);
      const charge = paymentAthlete?.outstandingCharges.find((item) => item.billingPeriod === billingPeriod);
      if (!paymentAthlete || !charge) {
        await ctx.reply("Ese periodo ya no tiene saldo pendiente. Inicia nuevamente el registro de pago.");
        return;
      }
      await updateTelegramFlow(flow.id, { billingPeriod, step: "select_payment_method" });
      await showPaymentMethod(ctx, `${paymentAthlete.firstName} ${paymentAthlete.lastName}`, paymentAthlete.isSelf);
    } catch (error) {
      console.error("Selecting Telegram billing period failed", error);
      await ctx.reply("No pude seleccionar el periodo. Intenta nuevamente.");
    }
  });

  instance.callbackQuery(/^payment:method:(yape|plin)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    const paymentMethod = ctx.match[1] as "yape" | "plin";
    if (!actor) return;

    try {
      const flow = await getActiveTelegramFlow(actor);
      if (!flow?.academyId || !flow.athleteId || flow.step !== "select_payment_method") {
        await ctx.reply("Este flujo ya expiró. Pulsa Registrar pago para comenzar otra vez.");
        return;
      }
      if (!(await requireTelegramAcademyAccess(
        ctx,
        actor,
        flow.academyId,
        "No tienes acceso a esa academia.",
      ))) return;
      const paymentAthletes = await getTelegramPaymentAthletes(
        actor.telegramUserId,
        flow.academyId,
      );
      const paymentAthlete = paymentAthletes.find((item) => item.athleteId === flow.athleteId);
      if (!paymentAthlete) {
        await ctx.reply(
          await accessUnavailableMessage(
            actor,
            "No encontramos el perfil vinculado. Inicia el flujo nuevamente.",
            flow.academyId,
          ),
        );
        return;
      }
      const charge = paymentAthlete.outstandingCharges.find((item) => item.billingPeriod === flow.billingPeriod);
      if (!charge) {
        await ctx.reply("Ese periodo ya no tiene saldo pendiente. Inicia nuevamente el registro de pago.");
        return;
      }
      const amount = charge.balance.toFixed(2);
      await updateTelegramFlow(flow.id, {
        paymentMethod,
        step: "select_amount",
      });
      await showAmount(ctx, amount);
    } catch (error) {
      console.error("Selecting Telegram payment method failed", error);
      await ctx.reply("No pude continuar el registro del pago. Intenta nuevamente.");
    }
  });

  instance.callbackQuery("payment:amount:default", async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    if (!actor) return;

    try {
      const flow = await getActiveTelegramFlow(actor);
      if (!flow?.academyId || flow.step !== "select_amount") {
        await ctx.reply("Este flujo ya expiró. Pulsa Registrar pago para comenzar otra vez.");
        return;
      }
      if (!(await requireTelegramAcademyAccess(
        ctx,
        actor,
        flow.academyId,
        "No tienes acceso a esa academia.",
      ))) return;
      const paymentAthlete = (await getTelegramPaymentAthletes(actor.telegramUserId, flow.academyId)).find((item) => item.athleteId === flow.athleteId);
      const charge = paymentAthlete?.outstandingCharges.find((item) => item.billingPeriod === flow.billingPeriod);
      if (!charge) {
        await ctx.reply("Ese periodo ya no tiene saldo pendiente. Inicia nuevamente el registro de pago.");
        return;
      }
      const amount = charge.balance.toFixed(2);
      await updateTelegramFlow(flow.id, { declaredAmount: amount, step: "awaiting_voucher" });
      await showVoucherPrompt(
        ctx,
        paymentAthlete
          ? `${paymentAthlete.firstName} ${paymentAthlete.lastName}`
          : "tu perfil",
        paymentAthlete?.isSelf ?? true,
        flow.paymentMethod ?? "yape",
        amount,
      );
    } catch (error) {
      console.error("Selecting Telegram default amount failed", error);
      await ctx.reply("No pude continuar el registro del pago. Intenta nuevamente.");
    }
  });

  instance.callbackQuery("payment:amount:other", async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    if (!actor) return;

    try {
      const flow = await getActiveTelegramFlow(actor);
      if (!flow || flow.step !== "select_amount") {
        await ctx.reply("Este flujo ya expiró. Pulsa Registrar pago para comenzar otra vez.");
        return;
      }
      if (
        flow.academyId &&
        !(await requireTelegramAcademyAccess(
          ctx,
          actor,
          flow.academyId,
          "No tienes acceso a esa academia.",
        ))
      ) return;
      await ctx.reply("Escribe el monto en soles, por ejemplo: 180.00", {
        reply_markup: cancelKeyboard(),
      });
    } catch (error) {
      console.error("Starting Telegram custom amount failed", error);
      await ctx.reply("No pude continuar el registro del pago. Intenta nuevamente.");
    }
  });

  instance.callbackQuery("payment:cancel", async (ctx) => {
    await ctx.answerCallbackQuery("Flujo cancelado");
    const actor = getActor(ctx);
    if (!actor) return;
    const flow = await getActiveTelegramFlow(actor);
    if (flow) await finishTelegramFlow(flow.id, "cancelled");
    await showCurrentTelegramHome(ctx, actor, "Flujo cancelado. ¿Qué deseas hacer?");
  });

  instance.callbackQuery("menu:children", async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    if (!actor) return;
    try {
      const academies = await getTelegramAcademies(actor.telegramUserId);
      if (academies.length === 0) {
        await ctx.reply(
          await accessUnavailableMessage(actor, invitationPrompt(actor.fullName)),
        );
        return;
      }
      const lines: string[] = [];
      for (const academy of academies) {
        const linkedAthletes = await getTelegramAuthorizedAthletes(
          actor.telegramUserId,
          academy.academyId,
        );
        lines.push(`*${academy.displayName}*`);
        lines.push(
          ...(linkedAthletes.length
            ? linkedAthletes.map((profile) =>
                profile.isSelf
                  ? `• Mi perfil: ${profile.firstName} ${profile.lastName}`
                  : `• ${profile.firstName} ${profile.lastName}`,
              )
            : ["• Sin perfiles vinculados"]),
        );
      }
      await ctx.reply(lines.join("\n"), { parse_mode: "Markdown", reply_markup: homeKeyboard() });
    } catch (error) {
      console.error("Loading Telegram profiles failed", error);
      await ctx.reply("No pude cargar tus perfiles ahora.");
    }
  });

  instance.callbackQuery("menu:schedule", async (ctx) => {
    await ctx.answerCallbackQuery();
    if (!(await requireTelegramMenuAccess(ctx))) return;
    await ctx.reply("Tus horarios y próximas clases están disponibles en el portal.", {
      reply_markup: portalKeyboard(),
    });
  });

  instance.callbackQuery("menu:balance", async (ctx) => {
    await ctx.answerCallbackQuery();
    if (!(await requireTelegramMenuAccess(ctx))) return;
    await ctx.reply("Puedes revisar tu estado de cuenta y tus comprobantes en el portal.", {
      reply_markup: portalKeyboard(),
    });
  });

  instance.callbackQuery("menu:portal", async (ctx) => {
    await ctx.answerCallbackQuery();
    if (!(await requireTelegramMenuAccess(ctx))) return;
    await ctx.reply("Abre el portal para consultar clases, pagos y datos de tu perfil.", {
      reply_markup: portalKeyboard(),
    });
  });

  instance.callbackQuery("menu:attendance", async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    if (!actor) return;
    const access = await getTelegramAccess(actor.telegramUserId);
    const allowed = access.academies.some((academy) =>
      ["academy_owner", "academy_admin"].includes(academy.role),
    );
    if (!allowed) {
      await ctx.reply(
        access.academies.length === 0 && !access.platformRole
          ? await accessUnavailableMessage(actor, invitationPrompt(actor.fullName))
          : "No tienes permisos para pasar asistencia.",
      );
      return;
    }
    await ctx.reply("Abre el panel de asistencia para seleccionar grupo y sesión.", {
      reply_markup: new InlineKeyboard().url("Abrir asistencia", new URL("/attendance", getAppUrl()).toString()),
    });
  });

  instance.callbackQuery("menu:collections", async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    if (!actor) return;
    const access = await getTelegramAccess(actor.telegramUserId);
    const allowed = access.academies.some((academy) =>
      ["academy_owner", "academy_admin", "finance"].includes(academy.role),
    );
    if (!allowed) {
      await ctx.reply(
        access.academies.length === 0 && !access.platformRole
          ? await accessUnavailableMessage(actor, invitationPrompt(actor.fullName))
          : "No tienes permisos para revisar cobranzas.",
      );
      return;
    }
    await ctx.reply("Abre el panel de cobranzas para revisar comprobantes.", {
      reply_markup: new InlineKeyboard().url("Abrir cobranzas", new URL("/payments", getAppUrl()).toString()),
    });
  });

  instance.callbackQuery("menu:platform", async (ctx) => {
    await ctx.answerCallbackQuery();
    const actor = getActor(ctx);
    if (!actor) return;
    const access = await getTelegramAccess(actor.telegramUserId);
    if (!["platform_owner", "platform_admin"].includes(access.platformRole ?? "")) {
      await ctx.reply("No tienes permisos para acceder al control de plataforma.");
      return;
    }
    await ctx.reply("Abre tu control plane para gestionar academias y soporte.", {
      reply_markup: new InlineKeyboard().url("Abrir plataforma", new URL("/platform", getAppUrl()).toString()),
    });
  });

  instance.on("message:text", async (ctx) => {
    const actor = getActor(ctx);
    if (!actor || ctx.message.text.startsWith("/")) return;

    try {
      const flow = await getActiveTelegramFlow(actor);
      if (!flow || flow.step !== "select_amount") return;
      if (
        flow.academyId &&
        !(await requireTelegramAcademyAccess(
          ctx,
          actor,
          flow.academyId,
          "No tienes acceso a esa academia.",
        ))
      ) return;
      const amount = parseAmount(ctx.message.text);
      if (!amount) {
        await ctx.reply("No reconocí ese monto. Escríbelo así: 180.00", {
          reply_markup: cancelKeyboard(),
        });
        return;
      }
      const paymentAthlete = flow.academyId
        ? (await getTelegramPaymentAthletes(actor.telegramUserId, flow.academyId)).find((item) => item.athleteId === flow.athleteId)
        : undefined;
      const charge = paymentAthlete?.outstandingCharges.find((item) => item.billingPeriod === flow.billingPeriod);
      if (!charge || Math.round(amount * 100) > Math.round(charge.balance * 100)) {
        await ctx.reply(charge ? `El monto supera el saldo de S/ ${charge.balance.toFixed(2)} para ${charge.billingPeriod}.` : "Ese periodo ya no tiene saldo pendiente. Inicia nuevamente el pago.", { reply_markup: cancelKeyboard() });
        return;
      }
      await updateTelegramFlow(flow.id, {
        declaredAmount: amount.toString(),
        step: "awaiting_voucher",
      });
      await showVoucherPrompt(
        ctx,
        paymentAthlete
          ? `${paymentAthlete.firstName} ${paymentAthlete.lastName}`
          : "tu perfil",
        paymentAthlete?.isSelf ?? true,
        flow.paymentMethod ?? "yape",
        amount.toFixed(2),
      );
    } catch (error) {
      console.error("Telegram amount message failed", error);
      await ctx.reply("No pude guardar ese monto. Intenta nuevamente.");
    }
  });

  const handleImage = async (ctx: Context, fileId: string, mimeType: string) => {
    const actor = getActor(ctx);
    if (!actor) return;
    try {
      const flow = await getActiveTelegramFlow(actor);
      if (!flow || flow.step !== "awaiting_voucher") {
        await showCurrentTelegramHome(
          ctx,
          actor,
          "Para enviar un voucher, pulsa Registrar pago en el menú.",
        );
        return;
      }
      if (
        flow.academyId &&
        !(await requireTelegramAcademyAccess(
          ctx,
          actor,
          flow.academyId,
          "No tienes acceso a esa academia.",
        ))
      ) return;
      await ctx.reply("Recibí tu voucher. Lo estoy revisando…");
      await persistVoucherFromTelegram(instance, ctx, flow, fileId, mimeType);
    } catch (error) {
      console.error("Telegram image handling failed", error);
      await ctx.reply("No pude procesar esa imagen. Intenta enviar otra foto más nítida.", {
        reply_markup: cancelKeyboard(),
      });
    }
  };

  instance.on("message:photo", async (ctx) => {
    const photo = ctx.message.photo.at(-1);
    if (photo) await handleImage(ctx, photo.file_id, "image/jpeg");
  });

  instance.on("message:document", async (ctx) => {
    const document = ctx.message.document;
    if (!document.mime_type?.startsWith("image/")) {
      await ctx.reply("Envía una foto o un archivo JPG, PNG o WEBP del voucher.");
      return;
    }
    await handleImage(ctx, document.file_id, document.mime_type);
  });
}

export function getTelegramBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN;

  if (!isConfigured(token)) {
    throw new Error("TELEGRAM_BOT_TOKEN is not configured.");
  }

  if (!bot) {
    bot = new Bot(token);
    registerHandlers(bot);
  }

  return bot;
}
