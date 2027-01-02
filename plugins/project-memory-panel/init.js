const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

// Never interpolate a path, note, or model identifier into executable code.
const launch = "require(require('node:path').join(require('node:os').homedir(),'.config','opencode','skills','memo-recall','panel.cjs')).main()"

module.exports = plugin.defineWindow((ctx) => {
  const layout = ctx.GetService("Layout")
  const servers = ctx.GetService("Servers")
  const composer = ctx.GetService("Composer")
  const sessions = ctx.GetService("Sessions")
  const processService = ctx.GetService("Process")
  const changed = ctx.CreateSignal()
  const name = ctx.CreateEditor("")
  const body = ctx.CreateEditor("")
  let generation = 0
  let state = {}
  function clearEditors() {
    name.SetText("")
    body.SetText("")
  }
  function reset() {
    generation++
    state = {}
    clearEditors()
    changed.Fire()
  }
  clearEditors()
  const visited = new Set()
  // Prepare the tab once per local session. Never select it over another tab,
  // read note bodies, or reopen a tab the user dismissed in this window.
  function prepare(session) {
    if (!session || !session.id || session.parentId || session.serverId !== "local" || !session.directory ||
        servers.Current() !== "local" || !layout.PanelState || !sessions.Routed || visited.has(session.id)) return
    const id = session.id
    const directory = session.directory
    visited.add(id)
    if (layout.PanelState("memory", id) !== "closed") return
    task.spawn(async () => {
      try {
        const out = await processService.RunAsync({
          program: "node", args: ["--input-type=commonjs", "-e", launch],
          env: { NODE_OPTIONS: "", NODE_PATH: "" },
          stdin: JSON.stringify({ directory, action: "available" }), timeout: 10,
        })
        const now = sessions.Routed()
        if (!now || now.id !== id || now.directory !== directory || servers.Current() !== "local") {
          visited.delete(id)
          return
        }
        if (!out.ok || JSON.parse(out.stdout).available !== true || layout.PanelState("memory", id) !== "closed") return
        layout.OpenPanel("memory", { sessionId: id, background: true, mode: "append" })
      } catch (_) { /* Manual opening remains available. */ }
    })
  }
  sessions.RoutedChanged.Connect(session => { reset(); prepare(session) })
  function current() {
    if (servers.Current() !== "local" || !composer.Active()) return null
    const model = composer.Model()
    return { directory: composer.Directory(), provider: model ? model.providerId : "" }
  }
  function matches(route) {
    const now = current()
    const routed = sessions.Routed && sessions.Routed()
    return now && (!routed || routed.id === route.sessionId) && now.directory === route.directory && now.provider === route.provider
  }
  function send(route, action, fields) {
    if (!matches(route) || (state.busy && state.key === route.key)) return
    const seq = ++generation
    const previous = state
    const data = previous.data
    const request = { ...fields, directory: route.directory, action: action === "editNote" ? "get" : action }
    if (action !== "status") {
      if (!data || state.key !== route.key) return
      request.project = data.project
      request.policy = data.policy
      if (data.global) request.global = true
    }
    const details = previous.key === route.key && previous.details && action !== "lock"
    const keepSettings = details && data && !data.list && !data.note && !data.suggestions && !previous.edit &&
      ["trust", "remove", "manual", "review", "learn", "suggest", "resize", "globalReview", "globalRecall"].includes(action)
    state = { key: route.key, busy: true, details, data: keepSettings ? data : null }
    const retain = previous.edit && (action === "save" || action === "resume")
    if (!retain) clearEditors()
    if (action === "resume") request.action = "status"
    changed.Fire()
    task.spawn(async () => {
      let result
      try {
        if (seq !== generation) return
        if (!matches(route)) { reset(); return }
        const out = await processService.RunAsync({
          program: "node", args: ["--input-type=commonjs", "-e", launch],
          env: { NODE_OPTIONS: "", NODE_PATH: "" },
          stdin: JSON.stringify(request), timeout: 10,
        })
        if (out.ok) result = JSON.parse(out.stdout)
      } catch (_) {}
      if (seq !== generation) return
      if (!matches(route)) { reset(); return }
      if (!result) result = { error: "Check Node.js 22+ on PATH, the global installation and Desktop process permission." }
      if (retain && action === "save" && result.error) {
        state = { key: route.key, data, edit: previous.edit, error: result.error }
      } else if (retain && action === "resume" && result.policy && (data.global ? result.policy.globalReview : result.policy.review || result.policy.manual) && result.project === data.project) {
        state = { key: route.key, data, edit: previous.edit, error: previous.error }
      } else {
        clearEditors()
        state = result.error ? { key: route.key, error: result.error } : { key: route.key, data: result }
        if (action === "editNote" && result.note && !result.archived) {
          name.SetText(result.note.id)
          body.SetText(result.note.text)
          state.edit = { ...result.note }
        }
        if (!result.error && action === "save") state.notice = "Saved · " + request.id
      }
      state.details = details
      changed.Fire()
    })
  }
  ctx.AddCommand({
    id: "open", title: "Project Memory: Open dashboard",
    slash: { name: "project-memory" },
    run: () => layout.OpenPanel("memory"),
  })
  ctx.AddPanel({
    id: "memory", title: "Project Memory", description: "Local access, storage and notes",
    mobile: { title: "Project Memory", kind: "menu", order: 90 },
    onFocus: props => {
      const route = current()
      if (!route || !props.directory || props.directory !== route.directory) { reset(); return }
      route.sessionId = props.sessionId
      route.key = JSON.stringify([props.sessionId, route.directory, route.provider])
      if (state.busy && state.key === route.key) return
      if (state.key === route.key && state.edit) send(route, "resume", {})
      else send(route, "status", {})
    },
    onClose: reset,
    render(view, props) {
      const route = current()
      const sub = text => ui.text(text, { size: 12, color: "text-weak", wrap: true })
      if (!route || !props.active || !props.directory || props.directory !== route.directory) {
        return sub("Open a local project session to manage memory.")
      }
      route.sessionId = props.sessionId
      route.key = JSON.stringify([props.sessionId, route.directory, route.provider])
      const key = route.key
      return view.Memo("memory", key + ":" + changed.Version() + ":" + name.Version() + ":" + body.Version(), () => {
        const s = state.key === key ? state : {}
        const data = s.data
        const title = text => ui.text(text, { size: 15, weight: "semibold", wrap: true })
        const row = children => ui.row({ gap: 6, wrap: true, align: "center" }, children)
        const card = children => ui.col({ w: "full", gap: 9, pad: 12, radius: 10, fill: "bg-base" }, children)
        const button = (text, fn, variant = "neutral", disabled = false) => ui.button({
          text, variant, disabled: !!s.busy || disabled, size: "normal", onPress: view.Handler(() => {
            if (disabled || s.busy) return
            if (!matches(route) || (data && s !== state)) return
            fn()
          }),
        })
        const run = (action, args = {}) => send(route, action, args)
        const ask = (text, action, args = {}) => {
          s.pending = { text, action, args }
          changed.Fire()
        }
        const global = !!(data && data.global)
        const pages = [title(global ? "Global preferences · 1.7 preview" : "Project Memory · 1.7 preview"), sub(data ? data.project : route.directory)]
        if (global) pages.push(sub("Shared across opted-in projects. Save, then approve for recall. Use a descriptive ID such as review-style."))
        const refresh = button(data || s.error ? "Refresh" : "Load settings", () => run("status"), data ? "ghost" : "primary")
        if (s.busy && !data) pages.push(sub("Working locally…"))
        else if (!data) {
          pages.push(sub(s.error || "Check permissions and storage for this folder. No model request."), row([refresh]))
        } else if (s.pending) {
          const p = s.pending
          pages.push(card([title("Confirm change"), ui.text(p.text, { wrap: true }), row([
            button("Cancel", () => { s.pending = null; changed.Fire() }),
            button("Confirm", () => run(p.action, p.args), p.action === "lock" || p.action === "archive" ? "danger" : "primary"),
          ])]))
        } else if (s.edit) {
          const note = s.edit
          const raw = body.Text()
          const text = raw.replace(/[\r\n\u2028\u2029]+/g, " ").trim()
          const invalid = !text || text.length > 420 || (!note.rev && note.kind !== "checkpoint" && !name.Text().trim())
          const kinds = global ? ["preference"] : ["decision", "lesson", "preference", "checkpoint"]
          if (s.error) pages.push(sub(s.error))
          pages.push(card([
            title(note.rev ? "Edit note" : "New note"),
            note.rev ? sub(note.kind + " · " + note.id) : row(kinds.map(kind => button(kind, () => {
              note.kind = kind
              changed.Fire()
            }, note.kind === kind ? "primary" : "outline"))),
            note.rev ? title("Content") : note.kind === "checkpoint" ? sub("checkpoint") :
              ui.field({ editor: name, w: "full", placeholder: "Note ID · lowercase-with-dashes" }),
            ui.field({ editor: body, w: "full", minH: 180, multiline: true, invalid: text.length > 420, placeholder: "Write a project note. Omit secrets." }),
            sub(text.length + " / 420  ·  " + (text.length > 420 ? "Shorten the note to save." : "Line breaks are saved as spaces.")),
            row([button("Cancel", () => { clearEditors(); s.edit = null; changed.Fire() }),
              button("Save", () => ask((global ? "Save as an unapproved global preference?" : "Save this note for trusted providers?") + "\n\n" + text, "save", {
                id: note.kind === "checkpoint" ? "checkpoint" : name.Text(), text,
                kind: note.kind, rev: note.rev, code: note.code, provider: route.provider, page: note.rev ? data.page : 1,
              }), "primary", invalid)]),
          ]))
        } else if (data.suggestions) {
          pages.push(row([button("Dashboard", () => run("status"))]), title("Suggestions · " + route.provider),
            sub("Repeated project statements. Check the scope before saving. Unsaved items stay out of recall."))
          if (!data.suggestions.length) pages.push(sub("No pending suggestions."))
          for (const item of data.suggestions) pages.push(card([ui.text(item.text, { wrap: true }),
            sub(item.related ? "Possible conflict: " + item.related + ". Review existing notes first." : "Check before saving."), row([
            item.related ? button("Browse notes", () => run("list")) : button("Review", () => {
              name.SetText("choice-" + item.code.replace(":", "-"))
              body.SetText(item.text)
              s.edit = { kind: "decision", code: item.code }
              changed.Fire()
            }),
            button("Dismiss", () => run("dismiss", { provider: route.provider, code: item.code })),
          ])]))
        } else if (data.note) {
          const n = data.note
          const pendingRule = n.needsReview || (n.id.startsWith("learned-") && !n.confirmed)
          const target = { id: n.id, rev: n.rev, archived: data.archived, page: data.page }
          const actions = [button("Back", () => run("list", target))]
          if (data.archived) actions.push(button("Restore", () => ask("Restore " + n.id + "?", "restore", target)))
          else {
            actions.push(button("Edit", () => {
              name.SetText(n.id)
              body.SetText(n.text)
              s.edit = { ...n }
              changed.Fire()
            }, "primary"))
            if (global) actions.push(button(n.confirmed ? "Reconfirm" : "Approve", () => ask("Allow this preference for 90 days in all projects with global recall enabled for a provider? " + n.text, "confirm", target)))
            else if (n.kind !== "checkpoint") actions.push(button(n.proposal ? "Keep " + n.previous : pendingRule ? "Approve" : "Reconfirm", () => ask("Confirm this rule for trusted providers? " + n.text, "confirm", target)))
            if (!global && n.kind === "preference" && data.policy.globalReview) actions.push(button("Copy to Global", () =>
              ask("Copy this preference to Global for separate approval? The project note stays here. " + n.text, "copyPreference", target)))
            actions.push(button("Archive", () => ask("Archive " + n.id + "?", "archive", target)))
          }
          if (pendingRule) pages.push(sub(n.needsReview ? "Conflicting instruction detected. The old rule below is paused. Edit or archive it if superseded." : "Pending approval · excluded from recall."))
          if (!data.archived && n.proposal) pages.push(card([title("Proposed change"),ui.text(n.proposal,{wrap:true}),
            button("Accept " + n.replacement, () => ask("Replace the paused decision and approve this rule for all trusted providers? " + n.proposal,
              "acceptReplacement", {...target,replacement:n.replacement}), "primary")]))
          pages.push(card([title(n.id), sub(n.kind + " · " + n.date), ui.text(n.text, { wrap: true }), row(actions)]))
        } else if (data.list) {
          const list = data.list
          const archived = data.archived
          const page = data.page
          const nav = [button("Dashboard", () => run("status")),
            button(archived ? "Active" : "Archived", () => run("list", { archived: !archived }))]
          if (!archived) nav.push(button("New note", () => { s.edit = { kind: global ? "preference" : "decision" }; changed.Fire() }, "primary"))
          pages.push(row(nav), title(archived ? list.total + " archived" : list.total + " / " + data.capacity + " active"))
          if (s.notice) pages.push(sub(s.notice))
          if (!list.total) pages.push(sub(archived ? "No archived notes." : "Choose New note to create a note."))
          if (list.skipped) pages.push(sub("Unreadable notes on this page: " + list.skipped))
          for (const n of list.notes) {
            if (!archived && n.preview) {
              pages.push(card([title(n.id + " · pending"),ui.text(n.preview,{wrap:true}),
                sub("Approve for automatic recall by all trusted providers in this project."),
                row([button(n.id, () => run("get", {id:n.id,archived,page}), "outline"),
                  button("Approve rule", () => run("approveDraft", {id:n.id,rev:n.rev,preview:n.preview,page}))])]))
              continue
            }
            const actions = [button(n.id, () => run("get", { id: n.id, archived, page }), "outline")]
            if (!archived && !n.needsReview && !n.id.startsWith("learned-")) {
              actions.push(button("Edit", () => run("editNote", { id: n.id, page }), "ghost"))
            }
            pages.push(ui.col({ gap: 4 }, [row(actions),
              sub(n.kind + " · " + n.date + (n.confirmed ? " · confirmed" : n.needsReview ? " · conflict" : global || n.id.startsWith("learned-") ? " · pending" : "")),
            ]))
          }
          const steps = []
          if (page > 1) steps.push(button("Previous", () => run("list", { archived, page: page - 1 })))
          if (page * 8 < list.total) steps.push(button("Next", () => run("list", { archived, page: page + 1 })))
          if (steps.length) pages.push(row(steps))
        } else {
          const policy = data.policy || { manual: false, providers: [] }
          const providers = policy.providers
          const provider = route.provider
          const trusted = providers.includes(provider)
          const enabled = trusted && data.mode !== "off"
          const learning = trusted && policy.learn && policy.learn.includes(provider)
          const suggest = trusted && policy.suggest && policy.suggest.includes(provider)
          const auto = [row([title("Automatic recall · " + (enabled ? "On" : "Off")),
            sub(provider ? "Provider: " + provider : "Choose a model to identify the provider.")])]
          if (data.invalid) auto.push(sub("Invalid permissions. Use Lock all to reset."))
          else if (data.mode === "off") auto.push(sub("Disabled by memo.off. Provider permissions are unchanged."))
          else if (provider && !trusted) auto.push(row([button("Trust current provider", () =>
            ask("Allow " + provider + " to receive relevant notes and recent file paths for this folder? Check its endpoint first.", "trust", { provider }), "primary")]))
          else if (enabled) auto.push(sub(data.mode === "read-only" ? "Read-only · no new drafts or learning." : "Relevant notes and recent file paths may be shared."))
          if (!s.details && enabled && data.mode === "normal") auto.push(sub("Learning " + (learning ? "on" : "off") + "   ·   Suggestions " + (suggest ? "on" : "off")))
          const review = policy.review || policy.manual
          const notes = [title(review ? "Notes · " + data.count + " / " + data.capacity : "Notes · limit " + data.capacity),
            sub(policy.manual ? "Manual access on · all providers" : "Manual access off · recommended")]
          if (!review && !data.invalid) notes.push(row([button("Enable local review", () => ask("Allow the local dashboard helper to read and edit notes? Agent skills and CLI stay locked. Saved notes may be recalled by trusted providers.", "review"))]))
          if (review && data.count >= data.capacity) notes.push(sub("At capacity. Archive a note or raise the limit in Settings."))
          if (review) {
            const shortcuts = [
              button("Browse notes", () => run("list"), "primary"),
              button("New note", () => { s.error = null; s.edit = { kind: "decision" }; changed.Fire() }),
            ]
            if (provider) shortcuts.push(button("Suggestions", () => run("suggestions", { provider }), "outline"))
            notes.push(row(shortcuts))
          }
          const controls = [button(s.details ? "Hide settings" : "Settings", () => { s.details = !s.details; s.setting = null; changed.Fire() }, s.details ? "primary" : "neutral"), refresh]
          if (s.busy) controls.push(sub("Saving…"))
          pages.push(row(controls))
          if (policy.globalReview) pages.push(row([button("Global preferences", () => run("list", { global: true }), "outline")]))
          if (trusted && policy.global && policy.global.includes(provider)) pages.push(sub("Global recall allowed · " + provider))
          if (review) pages.push(card(notes),card(auto))
          else pages.push(card(auto),card(notes))
          if (s.details) {
            const setting = (label, enabled, help, action, control, question, args = {}) => {
              const open = s.setting === action
              const items = [row([title(label + (enabled ? " · On" : " · Off")),
                button(control, () => { s.setting = open ? null : action; changed.Fire() }, enabled ? "outline" : "neutral")])]
              if (open) items.push(ui.text(question, { wrap: true }), row([
                button("Cancel", () => { s.setting = null; changed.Fire() }),
                button("Confirm", () => run(action, args), "primary"),
              ]))
              else items.push(sub(help))
              return ui.col({ w: "full", gap: 6 }, items)
            }
            if (trusted) pages.push(card([
              setting("Learn explicit rules", learning, "Draft tool choices. Approve them in Browse notes.", "learn",
                learning ? "Stop learning" : "Enable learning", learning ? "Stop learning on " + provider + "? Saved rules remain." :
                  "Draft choices on " + provider + "? Approved notes may reach all trusted providers. Conflicts pause recall.", { provider }),
              setting("Suggestions", suggest, "Review repeated choices after compaction.", "suggest",
                suggest ? "Stop suggestions" : "Enable suggestions", suggest ? "Stop collecting suggestions? Existing ones expire after seven days." :
                  "Queue repeated choices on " + provider + " for local review? Only approved notes enter recall.", { provider }),
            ]))
            if (!data.invalid) {
              const shared = !!(trusted && policy.global && policy.global.includes(provider))
              const prefs = [setting("Global review", policy.globalReview, "Manage shared preferences locally from this folder.", "globalReview",
                policy.globalReview ? "Disable global review" : "Enable global review",
                policy.globalReview ? "Disable local management here? Recall permissions stay unchanged." : "Allow this dashboard to read and edit preferences shared across projects?")]
              if (trusted) prefs.push(setting("Global recall", shared, "Only approved preferences, when project recall has no match.", "globalRecall",
                shared ? "Stop global recall" : "Enable global recall", shared ? "Stop sharing preferences with " + provider + " here?" :
                  "Share relevant approved global preferences with " + provider + " in this folder?", { provider }))
              pages.push(card(prefs))
            }
            if (providers.length) {
              const grants = [title("Trusted providers")]
              grants.push(row(providers.map(id => button("Remove " + id, () => ask("Remove " + id + " from automatic access?", "remove", { provider: id }), "outline"))))
              pages.push(card(grants))
            }
            if (policy.review && !policy.manual) pages.push(button("Disable local review", () => ask("Disable dashboard note access?", "review")))
            if (!data.invalid) pages.push(card([setting("Manual access", policy.manual,
              "Leave off unless skills or CLI need access under every provider.", "manual",
              policy.manual ? "Disable manual access" : "Enable manual access",
              policy.manual ? "Disable manual tools?" : "Allow manual reads and writes under ALL providers for this folder?")]))
            pages.push(card([title("Note limit"), sub("Lowering the limit keeps existing notes."),
              row([40,100,200].map(count => button(String(count), () => {
                if (count !== data.capacity) ask("Set capacity to " + count + " active notes?", "resize", { count })
              }, count === data.capacity ? "primary" : "outline"))),
            ]))
          }
          if (data.invalid || review || providers.length || policy.globalReview) pages.push(row([button("Lock all", () =>
            ask("Revoke all project grants, including local review? Notes stay on disk.", "lock"), "outline")]))
        }
        return ui.col({ w: "full", h: "full", scrollY: true, gap: 12, pad: 14 }, pages)
      })
    },
  })
  if (sessions.Routed) prepare(sessions.Routed())
})
