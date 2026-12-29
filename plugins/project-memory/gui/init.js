const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

// Never interpolate a path, note, or model identifier into executable code.
const launch = "require(require('node:path').join(require('node:os').homedir(),'.config','opencode','skills','memo-recall','panel.cjs')).main()"

module.exports = plugin.defineWindow((ctx) => {
  const layout = ctx.GetService("Layout")
  const servers = ctx.GetService("Servers")
  const composer = ctx.GetService("Composer")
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
  ctx.GetService("Sessions").RoutedChanged.Connect(reset)
  function current() {
    if (servers.Current() !== "local" || !composer.Active()) return null
    const model = composer.Model()
    return { directory: composer.Directory(), provider: model ? model.providerId : "" }
  }
  function matches(route) {
    const now = current()
    return now && now.directory === route.directory && now.provider === route.provider
  }
  function send(route, action, fields) {
    if (!matches(route) || (state.busy && state.key === route.key)) return
    const seq = ++generation
    const previous = state
    const data = previous.data
    const request = { ...fields, directory: route.directory, action }
    if (action !== "status") {
      if (!data || state.key !== route.key) return
      request.project = data.project
      request.policy = data.policy
    }
    state = { key: route.key, busy: true }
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
      } else if (retain && action === "resume" && result.policy && result.policy.manual && result.project === data.project) {
        state = { key: route.key, data, edit: previous.edit, error: previous.error }
      } else {
        clearEditors()
        state = result.error ? { key: route.key, error: result.error } : { key: route.key, data: result }
      }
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
      if (state.busy || !state.data) return
      const route = current()
      if (route) route.key = JSON.stringify([props.sessionId, route.directory, route.provider])
      if (route && state.key === route.key && state.edit) send(route, "resume", {})
      else reset()
    },
    onClose: reset,
    render(view, props) {
      const route = current()
      const sub = text => ui.text(text, { size: 12, color: "text-weak", wrap: true })
      if (!route || !props.active || !props.directory || props.directory !== route.directory) {
        return sub("Open a local project session to manage memory.")
      }
      route.key = JSON.stringify([props.sessionId, route.directory, route.provider])
      const key = route.key
      return view.Memo("memory", key + ":" + changed.Version() + ":" + name.Version() + ":" + body.Version(), () => {
        const s = state.key === key ? state : {}
        const data = s.data
        const title = text => ui.text(text, { size: 15, weight: "semibold", wrap: true })
        const row = children => ui.row({ gap: 6, wrap: true }, children)
        const card = children => ui.col({ w: "full", gap: 9, pad: 12, radius: 10, fill: "bg-base" }, children)
        const button = (text, fn, variant = "neutral") => ui.button({
          text, variant, size: "small", onPress: view.Handler(() => {
            if (!matches(route) || (data && s !== state)) return
            fn()
          }),
        })
        const run = (action, args = {}) => send(route, action, args)
        const ask = (text, action, args = {}) => {
          s.pending = { text, action, args }
          changed.Fire()
        }
        const pages = [title("Project Memory"), sub(data ? data.project : route.directory)]
        const refresh = button(data || s.error ? "Refresh" : "Load settings", () => run("status"), "primary")
        if (s.busy) pages.push(sub("Reading local settings…"))
        else if (!data) {
          pages.push(sub(s.error || "Check permissions and storage for this folder. No model request."), row([refresh]))
        } else if (s.pending) {
          const p = s.pending
          pages.push(card([title("Confirm change"), ui.text(p.text, { wrap: true }), row([
            button("Cancel", () => { s.pending = null; changed.Fire() }),
            button("Confirm", () => run(p.action, p.args), "primary"),
          ])]))
        } else if (s.edit) {
          const note = s.edit
          const kinds = ["decision", "lesson", "preference", "checkpoint"]
          if (s.error) pages.push(sub(s.error))
          pages.push(card([
            title(note.rev ? "Edit " + note.id : "New note"),
            note.rev ? sub(note.kind) : row(kinds.map(kind => button(kind, () => {
              note.kind = kind
              changed.Fire()
            }, note.kind === kind ? "primary" : "outline"))),
            note.rev || note.kind === "checkpoint" ? sub(note.id || "checkpoint") :
              ui.field({ editor: name, placeholder: "lowercase-id" }),
            ui.field({ editor: body, placeholder: "One line, no secrets" }),
            sub(body.Text().length + " / 420  ·  Authorized providers may receive this note."),
            row([button("Cancel", () => { clearEditors(); s.edit = null; changed.Fire() }),
              button("Save", () => ask("Save this note in the project store?", "save", {
                id: note.kind === "checkpoint" ? "checkpoint" : name.Text(), text: body.Text(),
                kind: note.kind, rev: note.rev,
              }), "primary")]),
          ]))
        } else if (data.note) {
          const n = data.note
          const target = { id: n.id, rev: n.rev, archived: data.archived, page: data.page }
          const actions = [button("Back", () => run("list", target))]
          if (data.archived) actions.push(button("Restore", () => ask("Restore " + n.id + "?", "restore", target)))
          else {
            actions.push(button("Edit", () => {
              name.SetText(n.id)
              body.SetText(n.text)
              s.edit = { ...n }
              changed.Fire()
            }))
            if (n.kind !== "checkpoint") actions.push(button("Reconfirm", () => ask("Confirm this rule still applies?", "confirm", target)))
            actions.push(button("Archive", () => ask("Archive " + n.id + "?", "archive", target)))
          }
          pages.push(card([title(n.id), sub(n.kind + " · " + n.date), ui.text(n.text, { wrap: true }), row(actions)]))
        } else if (data.list) {
          const list = data.list
          const archived = data.archived
          const page = data.page
          const nav = [button("Settings", () => run("status")),
            button(archived ? "Active" : "Archive", () => run("list", { archived: !archived }))]
          if (!archived) nav.push(button("New note", () => { s.edit = { kind: "decision" }; changed.Fire() }, "primary"))
          pages.push(row(nav), title(archived ? list.total + " archived" : list.total + " / " + data.capacity + " active"))
          if (list.skipped) pages.push(sub("Unreadable notes on this page: " + list.skipped))
          for (const n of list.notes) pages.push(card([
            sub(n.kind + " · " + n.date + (n.confirmed ? " · confirmed" : "")),
            button(n.id, () => run("get", { id: n.id, archived, page }), "outline"),
          ]))
          const steps = []
          if (page > 1) steps.push(button("Previous", () => run("list", { archived, page: page - 1 })))
          if (page * 8 < list.total) steps.push(button("Next", () => run("list", { archived, page: page + 1 })))
          if (steps.length) pages.push(row(steps))
        } else {
          const policy = data.policy || { manual: false, providers: [] }
          const providers = policy.providers
          const provider = route.provider
          const trusted = providers.includes(provider)
          pages.push(row([refresh, button("Lock all", () => ask("Revoke automatic and manual access? Notes stay on disk.", "lock"), "outline")]))
          if (data.invalid) pages.push(sub("Invalid policy. Use Lock all to reset it."))
          if (data.mode !== "normal") pages.push(sub("Automation override: " + data.mode + ". File flags still apply."))
          const auto = [title("Automatic recall"), sub("Current provider: " + (provider || "unknown"))]
          if (provider && !trusted && !data.invalid) auto.push(row([button("Trust current provider", () =>
            ask("Allow " + provider + " to receive relevant project notes and track edited paths? Verify the endpoint first.", "trust", { provider }), "primary")]))
          if (!providers.length) auto.push(sub("Locked · no trusted providers"))
          for (const id of providers) auto.push(row([button("Remove " + id, () => ask("Remove " + id + " from automatic access?", "remove", { provider: id }))]))
          pages.push(card(auto))
          const manual = [title("Manual access · " + (policy.manual ? "on" : "off")),
            sub("Skills and CLI can read and change notes under any provider. The automatic allowlist does not apply.")]
          if (!data.invalid) manual.push(row([button(policy.manual ? "Disable" : "Enable manual access", () =>
            ask(policy.manual ? "Disable manual tools and note browsing?" : "Allow manual reads and writes under ALL providers for this folder?", "manual"))]))
          if (policy.manual) manual.push(row([button("Browse notes", () => run("list"), "primary")]))
          pages.push(card(manual), card([title("Storage"), sub("Active notes · lowering the limit keeps existing notes."),
            row([40,100,200].map(count => button(String(count), () => {
              if (count !== data.capacity) ask("Set capacity to " + count + " active notes?", "resize", { count })
            }, count === data.capacity ? "primary" : "outline"))),
            sub("Automatic context: up to 800 JSON characters · No background AI"),
          ]))
        }
        return ui.col({ w: "full", h: "full", scrollY: true, gap: 12, pad: 14 }, pages)
      })
    },
  })
})
