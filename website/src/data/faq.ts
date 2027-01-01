export type FaqItem = {
  question: string;
  answerHtml: string;
};

/** Strip tags/entities for FAQPage JSON-LD text answers. */
export function faqAnswerPlainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export const faqItems: FaqItem[] = [
  {
    question: "What is YARK?",
    answerHtml: `
      <p>
        YARK is a Windows desktop app for managing <strong>local</strong>
        ARK: Survival Ascended dedicated servers — profiles, SteamCMD install/update
        on the <strong>Downloads</strong> queue, CurseForge mod IDs, backups, logs,
        clusters, and INI configuration in one place.
      </p>`,
  },
  {
    question: "Is YARK free? Are any features behind a paid tier?",
    answerHtml: `
      <p>
        YARK is free and open source (GPL-3.0). There is no paid tier, no account, and no
        feature locked behind a subscription — the source is on
        <a href="https://github.com/gabomarin/yark">GitHub</a>.
      </p>`,
  },
  {
    question: "What makes YARK different as an ASA server manager?",
    answerHtml: `
      <ul>
        <li><strong>Hosted Resources</strong>: serve your admin list, ban list, or dynamic config
          from YARK itself on a local URL, instead of a Gist, Pastebin, or web server.</li>
        <li><strong>Configuration wizard</strong>: start from a server profile, tune pacing, breeding,
          world, and quality-of-life settings, then review every change before it is applied.</li>
        <li><strong>CurseForge without an API key</strong>: browse mods and manage Project IDs,
          load order, and map-mod links from the desktop app, with no key to request or paste.</li>
        <li><strong>Map search</strong>: find official maps and CurseForge map mods in one
          searchable picker, then assign them to a server.</li>
        <li><strong>Visual INI editor</strong>: searchable settings with descriptions, pinned
          favorites, a single-player rates preview, and saves that merge edits made outside YARK.</li>
        <li><strong>Copy configuration</strong> between servers, <strong>cluster INI templates</strong>,
          and <strong>Import install</strong> for servers you already have.</li>
        <li><strong>Maintenance</strong>: scheduled restarts with in-game chat warnings, an optional
          wild dino wipe, and opt-in auto-update.</li>
      </ul>`,
  },
  {
    question: "How do I keep an admin list (AdminListURL) without hosting a file on the internet?",
    answerHtml: `
      <p>
        ASA reads admins from <code>AdminListURL</code>, which normally means keeping a text file
        on a Gist, Pastebin, or web server — and if that host goes down or changes the link, your
        admins lose access. With <strong>Hosted Resources</strong>, YARK serves the list itself on a
        local-only URL (<code>http://127.0.0.1:&lt;port&gt;/…</code>) intended for an ASA server
        running on the same PC. You edit it from YARK, every save keeps a revision you can restore, and on the RCON
        <strong>Admins</strong> tab you can add or remove admins directly. The same works for ban
        lists and dynamic config. Hosted Resources is experimental and off by default; YARK has to be
        open (close-to-tray is fine) for the URL to answer. See
        <a href="${import.meta.env.BASE_URL}docs/hosted-resources/">Hosted Resources</a>.
      </p>`,
  },
  {
    question: "Will updating or stopping the server lose world progress?",
    answerHtml: `
      <p>
        YARK is built to avoid it. Safe update takes a world backup first and waits up to 5 minutes
        for ASA to reach running after the update; a server that is still starting after that is
        reported with a warning, not treated as a failed update. If the update itself fails, YARK
        restores that backup. The restore covers the world, profiles, and tribes — it does not roll
        the ASA server files back to the previous build. Stop sends
        <code>SaveWorld</code> and waits for the world file to finish writing before closing ASA.
        Scheduled backups and player join/leave snapshots run alongside. Still, take a backup before
        wipes or big changes.
      </p>`,
  },
  {
    question: "Is YARK stable enough to run my server?",
    answerHtml: `
      <p>
        It runs real servers today, including the author's own. It is still a <strong>0.x beta</strong>
        under active development: new releases usually ship every week or two, every fix is listed
        in the <a href="${import.meta.env.BASE_URL}changelog/">changelog</a>, and screens can change
        between versions.
      </p>`,
  },
  {
    question: "What do I need to run it?",
    answerHtml: `
      <p>
        A Windows PC that can run ASA dedicated servers, enough disk for installs and backups,
        and <strong>SteamCMD</strong> pointed in Settings. YARK itself is a desktop manager —
        it does not replace SteamCMD or the ASA server binaries.
      </p>`,
  },
  {
    question: "Does YARK host my servers in the cloud?",
    answerHtml: `
      <p>
        No. YARK is not a cloud host and not an official Wildcard product. You run dedicated
        server binaries on your own Windows machine; the app manages them locally.
      </p>`,
  },
  {
    question: "Can I run multiple servers?",
    answerHtml: `
      <p>
        Yes. Create one profile per install path. Give each profile unique game, query, and
        RCON ports. Clusters share a Cluster ID and directory when you want transfers between maps.
      </p>`,
  },
  {
    question: "Where is my data stored?",
    answerHtml: `
      <p>
        Server profiles and app settings stay on your PC (local SQLite). There is no YARK cloud
        account. Network use covers SteamCMD, Wildcard’s public status CDN for the displayed
        network version, and CurseForge metadata via a small Cloudflare Worker proxy.
      </p>`,
  },
  {
    question: "What happens on a safe update or restart?",
    answerHtml: `
      <p>
        Safe update can stop the instance, take a fail-hard <code>pre_update</code> backup,
        run SteamCMD, then restart or roll back if something goes wrong. Restart follows a
        stop → <code>pre_restart</code> backup → start path under one lock. If a required backup
        step fails, the operation stops instead of continuing blind.
      </p>`,
  },
  {
    question: "Can YARK schedule restarts or auto-updates?",
    answerHtml: `
      <p>
        Yes — the per-server <strong>Maintenance</strong> tab (off by default) can schedule
        restarts with in-game chat warnings, an optional wild dino wipe after restart, and
        opt-in auto-update when a newer dedicated build is available. Jobs only run while
        YARK is open (same honesty as scheduled world backups).
      </p>`,
  },
  {
    question: "Does YARK download CurseForge mods for me?",
    answerHtml: `
      <p>
        No. The Mods tab manages CurseForge Project IDs and enable/disable state. Enabled IDs
        are passed at launch as <code>-mods=</code>. YARK wires launch IDs and metadata — it does
        not download or install mod files for you.
      </p>`,
  },
  {
    question: "Can I run CurseForge Maps / custom ASA worlds?",
    answerHtml: `
      <p>
        Yes. Enable the map pack on the <strong>Mods</strong> tab, then choose it under
        Server Information → <strong>Map</strong> (<strong>Map mods</strong> group, or
        <strong>Custom…</strong> with the author launch token such as
        <code>Svartalfheim_WP</code>). Enabling a Maps mod does not change your current map —
        you pick when to switch. Start is blocked if the custom map’s linked pack is missing or
        disabled. See
        <a href="${import.meta.env.BASE_URL}docs/mods/#maps--custom-worlds">Mods → Maps / custom worlds</a>.
      </p>`,
  },
  {
    question: "How do backups work?",
    answerHtml: `
      <p>
        Backups are ZIP archives per server for <strong>world</strong>, <strong>players</strong>
        (join/leave snapshots), and <strong>INI</strong>. Schedule world backups; player profiles
        are saved when players join or leave. Safe update / restart create a world snapshot
        on the critical path (world archives already include profiles for the active map).
        INI archives still come from saves in the INI editor and manual Backup now.
      </p>`,
  },
  {
    question: "Windows SmartScreen / antivirus flags the installer. Is that expected?",
    answerHtml: `
      <p>
        It can happen: the installer is not code-signed yet, so Windows has no publisher
        reputation for it. Prefer downloading only from the official
        GitHub Releases page or the download button on this site (same release assets). Before
        running it, compare the file's SHA-256 with the digest GitHub shows for that release
        asset; the Getting started guide has the PowerShell command.
      </p>`,
  },
  {
    question: "How do I update the app vs the ASA server files?",
    answerHtml: `
      <p>
        <strong>YARK itself:</strong> Settings → <strong>About</strong> (or click the
        accented sidebar version when an update is waiting). Check, download, then restart to
        install. Packaged builds use GitHub Releases; you can still grab the installer from
        Releases manually if needed.
        <strong>ASA dedicated files:</strong> use Update / Verify inside the app — that talks to
        SteamCMD and can run the safe-update path with backups.
      </p>`,
  },
  {
    question: "Can I copy settings between servers?",
    answerHtml: `
      <p>
        Yes. Use <strong>Copy configuration</strong> from a server card or workspace Quick actions.
        Select stopped targets and the categories to copy (INI, mods, launch args, backup policy,
        crash recovery, maintenance schedule, Ark Server API flags, max players, optional passwords).
        Identity, ports, cluster, and world saves are never copied.
        See the <a href="${import.meta.env.BASE_URL}docs/copy-configuration/">Copy configuration</a> guide.
      </p>`,
  },
  {
    question: "How do clusters work in YARK?",
    answerHtml: `
      <p>
        Members share a Cluster ID and shared directory. The Clusters page can create a cluster,
        add or remove stopped members, and manage optional INI templates (Promote / Restore / Seed).
        Create-server can also join an existing fleet cluster. Compliance checks are profile math —
        not a live in-game transfer probe. See <a href="${import.meta.env.BASE_URL}docs/clusters/">Clusters</a>.
      </p>`,
  },
  {
    question: "Where can I get help or report a bug?",
    answerHtml: `
      <p>
        Open an issue on
        <a href="https://github.com/gabomarin/yark/issues">GitHub Issues</a>
        or join the
        <a href="https://discord.gg/DQ8nes63w7">YARK Discord</a>.
        Include the YARK version, what you tried, and relevant logs (avoid pasting admin/RCON
        passwords). Operator guides live under <a href="${import.meta.env.BASE_URL}docs/">Docs</a>.
      </p>`,
  },
];
