import { InlineKeyboard } from 'grammy';
import * as db from './db.js';
import { isAdminId, levelLabel, nowSec, withLock } from './seats.js';
import { todayTehran } from './logic.js';

// Each row has a title and an open prompt. Offset the tracks so learners at
// different levels have distinct writing situations on any given Tehran day.
const tracks = {
  A2: [
    ['Ein Tag ohne Handy', 'Wann brauchst du dein Handy? Was kannst du heute ohne Handy machen?'],
    ['Drei Dinge in meiner Tasche', 'Was hast du dabei? Wofür brauchst du die drei Dinge?'],
    ['Mein Frühstückscafé', 'Was steht auf deiner Speisekarte? Was kostet es?'],
    ['Ein Foto von heute', 'Was sieht man auf dem Foto? Warum magst du es?'],
    ['Der letzte Bus', 'Du hast den Bus verpasst. Wie kommst du nach Hause?'],
    ['Mein Lieblingsgeräusch', 'Was hörst du gern? Wo und wann hörst du es?'],
    ['Ein Gast kommt', 'Was kochst du? Wie bereitest du dein Zimmer vor?'],
    ['Meine Straße', 'Was gibt es in deiner Straße? Was fehlt dort?'],
    ['Ein kleiner Erfolg', 'Was kannst du heute besser als vor einem Monat?'],
    ['Mein perfekter Sonntag', 'Wann stehst du auf? Wen triffst du und was macht ihr?'],
    ['Eine neue Farbe', 'Dein Zimmer bekommt eine neue Farbe. Welche wählst du und warum?'],
    ['Ein Geschenk ohne Geld', 'Was kannst du für einen Freund machen?'],
    ['Ein Tier für einen Tag', 'Welches Tier bist du? Wo schläfst du und was isst du?'],
    ['Auf dem Markt', 'Was kaufst du für ein Picknick? Beschreibe deinen Einkauf.'],
    ['Mein Weg zum Kurs', 'Wie kommst du dorthin? Was siehst du unterwegs?'],
    ['Ein fremder Schlüssel', 'Du findest einen Schlüssel. Wo liegt er? Was machst du jetzt?'],
    ['Ein Lied im Kopf', 'Welches Lied hörst du oft? Wie fühlst du dich dabei?'],
    ['Mein kleines Fest', 'Wen lädst du ein? Was gibt es zu essen und zu trinken?'],
    ['Eine Stunde frei', 'Du hast plötzlich Zeit. Was machst du damit?'],
    ['Als Kind', 'Wo hast du früher gespielt? Mit wem warst du dort?'],
    ['Im Regen', 'Wie ist das Wetter heute? Was machst du bei Regen?'],
    ['Ein guter Nachbar', 'Wie kann man Nachbarn helfen? Erzähle ein Beispiel.'],
    ['Ein Brief aus dem Urlaub', 'Wo bist du? Was hast du gestern gemacht?'],
    ['Mein Lieblingswort', 'Welches deutsche Wort magst du? Schreibe eine kleine Geschichte damit.'],
    ['Mein Fenster', 'Was siehst du am Morgen draußen? Was ist abends anders?'],
    ['Ein neuer Sport', 'Welchen Sport möchtest du lernen? Was brauchst du dafür?'],
    ['Verloren und gefunden', 'Was hast du einmal verloren? Wo hast du es wiedergefunden?'],
    ['Ein Tag im Park', 'Wer ist dort? Was machen die Menschen im Park?'],
  ],
  B1: [
    ['Eine mutige Frage', 'Erzähle von einer Frage, die du dich zuerst nicht getraut hast zu stellen.'],
    ['Der falsche Zug', 'Eine Verwechslung führt zu einem schönen Erlebnis. Wie ist das passiert?'],
    ['Ein Laden mit Geschichte', 'Welchen Laden würdest du vermissen, wenn er morgen schließen würde?'],
    ['Eine Woche ohne Plastik', 'Was würde dir dabei leichtfallen und wo bräuchtest du eine Alternative?'],
    ['Der beste Fehler', 'Was hast du aus einem Missverständnis beim Deutschlernen gelernt?'],
    ['Ein Anruf von früher', 'Eine alte Freundin meldet sich nach Jahren. Was erzählt ihr euch?'],
    ['Mein erster Arbeitstag', 'Wie könnte man neuen Kollegen den Einstieg erleichtern?'],
    ['Eine Reise in der eigenen Stadt', 'Plane einen Ausflug für jemanden, der deine Stadt noch nicht kennt.'],
    ['Ein Rezept mit Erinnerungen', 'Wer hat dir das Gericht gezeigt? Wie bereitest du es heute zu?'],
    ['Die gute Nachricht', 'Welche Nachricht hat deine Pläne verändert? Beschreibe deine Reaktion.'],
    ['Ein Platz zum Lernen', 'Vergleiche zwei Orte, an denen du dich unterschiedlich gut konzentrieren kannst.'],
    ['Etwas geliehen', 'Du hast etwas Geliehenes beschädigt. Wie erklärst du es und welche Lösung schlägst du vor?'],
    ['Ein kleines Abenteuer', 'Beschreibe einen spontanen Ausflug und eine überraschende Begegnung.'],
    ['Mein Wunschberuf als Kind', 'Was wolltest du werden? Wie hat sich dein Wunsch verändert?'],
    ['Ein Fest für die Straße', 'Wie würdest du die Nachbarn überzeugen und wer könnte welche Aufgabe übernehmen?'],
    ['Ein nützlicher Rat', 'Welchen Rat hast du erst später verstanden? Erzähle von der Situation.'],
    ['Ein Tag im Tausch', 'Mit wem würdest du gern den Alltag tauschen und was würdest du lernen?'],
    ['Eine Gewohnheit ändern', 'Was möchtest du seltener tun und wie könntest du anfangen?'],
    ['Eine unerwartete Hilfe', 'Wann hat dir ein fremder Mensch geholfen? Wie ging es weiter?'],
    ['Ein freier Kurs', 'Welchen Kurs würdest du selbst anbieten und wie sähe die erste Stunde aus?'],
    ['Der perfekte Treffpunkt', 'Wo könnten sich Lernende regelmäßig treffen? Begründe deinen Vorschlag.'],
    ['Ein Gegenstand erzählt', 'Dein ältester Gegenstand kann sprechen. Welche Geschichte erzählt er?'],
    ['Ein Nachmittag ohne Strom', 'Wie ändern sich deine Pläne und was macht trotzdem Spaß?'],
    ['Eine schwierige Entscheidung', 'Welche zwei Möglichkeiten hattest du und wie hast du dich entschieden?'],
    ['Ein ungewohnter Geschmack', 'Was hast du zum ersten Mal probiert? Würdest du es noch einmal essen?'],
    ['Eine Nachricht an mich selbst', 'Was möchtest du in einem Jahr erreicht haben? Erkläre deinen Plan.'],
    ['Mein erster Tag im Ausland', 'Was würdest du zuerst organisieren und wen würdest du um Hilfe bitten?'],
    ['Ein gemeinsames Ziel', 'Wie hat eine Gruppe ein Problem gelöst und was war deine Aufgabe?'],
  ],
  B2C1: [
    ['Die stille Stadt', 'Wem würde ein autofreier Sonntag nützen, und welche Ausnahmen wären sinnvoll?'],
    ['Das Recht auf Unerreichbarkeit', 'Wann wird schnelle Erreichbarkeit zur Belastung? Formuliere eine faire Regel.'],
    ['Reparieren oder ersetzen?', 'Wäge Kosten, Bequemlichkeit und Nachhaltigkeit an einem konkreten Gegenstand ab.'],
    ['Die Macht der Empfehlung', 'Wie beeinflussen Algorithmen deinen Geschmack? Beschreibe ein Gegenbeispiel.'],
    ['Zeit statt Gehalt', 'Würdest du für einen freien Wochentag auf Einkommen verzichten? Begründe die Bedingungen.'],
    ['Öffentliche Räume', 'Wie müsste ein Platz gestaltet sein, damit niemand etwas kaufen muss, um dort zu bleiben?'],
    ['Lernen mit KI', 'Wann vertieft eine automatische Korrektur das Verständnis und wann verhindert sie es?'],
    ['Die Sprache der Höflichkeit', 'Vergleiche eine höfliche Ablehnung in zwei Sprachen und erkläre mögliche Missverständnisse.'],
    ['Erinnerung und Wahrheit', 'Warum erinnern sich zwei Menschen unterschiedlich an denselben Tag? Erzähle aus beiden Perspektiven.'],
    ['Beruf oder Berufung?', 'Welche Risiken hat der Rat, die eigene Leidenschaft zum Beruf zu machen?'],
    ['Die unsichtbare Arbeit', 'Welche alltägliche Tätigkeit wird oft übersehen? Wie könnte sie gerechter verteilt werden?'],
    ['Ein Leben auf Probe', 'Sollte man vor wichtigen Entscheidungen eine Probezeit bekommen? Diskutiere ein Beispiel.'],
    ['Lokaler Tourismus', 'Wie lassen sich die Interessen von Gästen und Anwohnern in Einklang bringen?'],
    ['Wert der Langeweile', 'In welcher Situation hat dich Leerlauf auf eine neue Idee gebracht? Ziehe ein Fazit.'],
    ['Eine Schule ohne Noten', 'Welche Form von Rückmeldung könnte Noten ersetzen und wo hätte sie Grenzen?'],
    ['Die zweite Chance', 'Welche Fehler sollten in einem Bewerbungsverfahren keine Rolle mehr spielen?'],
    ['Fehlerkultur', 'Was unterscheidet eine ehrliche Entschuldigung von einer bloßen Rechtfertigung?'],
    ['Das letzte Bargeld', 'Wen würde eine vollständig digitale Bezahlung ausschließen? Schlage eine Lösung vor.'],
    ['Wer besitzt die Zeit?', 'Wie verändert flexible Arbeit die Grenze zwischen Freiheit und Erwartungsdruck?'],
    ['Leihen statt besitzen', 'Welche Gegenstände sollte eine Nachbarschaft teilen und wie ließe sich das organisieren?'],
    ['Die gute Kritik', 'Beschreibe eine Kritik, die du zunächst abgelehnt hast. Was hat deine Sicht verändert?'],
    ['Ein Ort im Wandel', 'Was gewinnt und was verliert ein Viertel, wenn es modernisiert wird?'],
    ['Das Recht auf Ruhe', 'Wie würdest du einen Konflikt zwischen Nachtleben und Schlafbedürfnis vermitteln?'],
    ['Mehrsprachige Identität', 'Wie verändert sich dein Auftreten, wenn du die Sprache wechselst?'],
    ['Vertrauen im Netz', 'Welche Hinweise machen eine Nachricht glaubwürdig? Prüfe deine Kriterien an einem Beispiel.'],
    ['Das ideale Ehrenamt', 'Wie könnte eine Stadt Menschen mit wenig Freizeit für freiwillige Arbeit gewinnen?'],
    ['Die Kosten der Auswahl', 'Wann machen viele Möglichkeiten eine Entscheidung schlechter? Entwickle eine Strategie.'],
    ['Tradition neu gedacht', 'Welche Gewohnheit würdest du bewahren, welche verändern? Begründe die Auswahl.'],
  ],
};
const extra = [
  'Erzähle auch von einem kleinen Problem.', 'Beschreibe einen überraschenden Moment.',
  'Was würdest du morgen anders machen?', 'Wie sieht das eine andere Person?',
];

export function dailyTopic(level, date) {
  const track = tracks[level] || tracks.B1;
  const day = Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
  const offset = { A2: 0, B1: 9, B2C1: 18, EXCL: 22 }[level] || 0;
  const [theme, question] = track[(day + offset) % track.length];
  const variation = extra[Math.floor(day / track.length) % extra.length];
  return { theme, prompt: `${question} ${variation}` };
}

export async function postThemes(bot, env, date = todayTehran(), onlyChat = null) {
  const rows = await env.DB.prepare(`SELECT lg.* FROM level_groups lg
    LEFT JOIN themes t ON t.chat_id=lg.chat_id AND t.date=?
    WHERE t.chat_id IS NULL AND NOT EXISTS (SELECT 1 FROM bot_state s WHERE s.chat_id=lg.chat_id
      AND s.key='themes_disabled' AND s.value='1')`).bind(date).all();
  for (const group of rows.results) {
    const id = group.chat_id;
    if (onlyChat != null && id !== onlyChat) continue;
    try {
      await withLock(env, `theme_${id}`, async () => {
        if (await db.getTheme(env.DB, id, date) || await db.getState(env.DB, id, 'themes_disabled') === '1') return;
        const chat = await bot.api.getChat(id);
        if (!['group','supergroup'].includes(chat.type)) return;
        const topic = dailyTopic(group.level, date);
        const text = `💡 <b>Schreibthema · ${levelLabel(group.level)}</b>\n\n<b>${topic.theme}</b>\n${topic.prompt}\n\n+10 Bonuspunkte für einen passenden Bericht.`;
        await bot.api.sendMessage(id, text, { parse_mode: 'HTML' });
        await db.saveTheme(env.DB, id, date, topic.theme, topic.prompt, nowSec());
      });
    } catch (e) { console.error('Theme delivery failed', id, e.description || e.message); }
  }
}

export function registerThemeCommands(bot, env) {
  async function chooser(ctx) {
    const kb = new InlineKeyboard();
    const groups = await db.getAllLevelGroups(env.DB);
    for (const g of groups) {
      const paused = await db.getState(env.DB, g.chat_id, 'themes_disabled') === '1';
      kb.text(`${paused ? '▶️ Resume' : '⏸ Pause'} · ${levelLabel(g.level)} · ${g.title || g.chat_id}`.slice(0,62),
        `themes:${paused ? 'on' : 'off'}:${g.chat_id}`).row();
    }
    kb.text('⬅️ Admin panel','a:menu');
    const text = 'Daily writing topics\nChoose a group to pause or resume its topics. Membership stays unchanged.';
    if (!ctx.callbackQuery) return ctx.reply(text, { reply_markup: kb });
    return ctx.editMessageText(text, { reply_markup: kb }).catch(() => {});
  }

  async function change(ctx, chatId, enabled) {
    if (!await db.getLevelGroup(env.DB, chatId)) return ctx.reply('This group is not registered.');
    await db.setState(env.DB, chatId, 'themes_disabled', enabled ? '0' : '1');
    if (enabled) await postThemes(bot, env, todayTehran(), chatId);
    if (ctx.callbackQuery) return chooser(ctx);
    return ctx.reply(enabled ? '▶️ Daily topics resumed for this group.' : '⏸ Daily topics paused for this group.');
  }
  for (const command of ['d_themes','e_themes']) {
    bot.command(command, ctx => {
      if (!isAdminId(env, ctx.from?.id)) return;
      if (ctx.chat.type === 'private') return chooser(ctx);
      if (['group','supergroup'].includes(ctx.chat.type)) return change(ctx, ctx.chat.id, command === 'e_themes');
    });
  }
  bot.callbackQuery(/^themes:(on|off):(-?\d+)$/, async ctx => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (ctx.chat?.type !== 'private' || !isAdminId(env, ctx.from.id)) return;
    return change(ctx, Number(ctx.match[2]), ctx.match[1] === 'on');
  });
}
