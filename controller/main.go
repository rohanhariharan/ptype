package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/charmbracelet/bubbles/textinput"
	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"
)

type tab int

const (
	tabOverview tab = iota
	tabTimeline
	tabTalk
	tabRequests
	tabMCPs
	tabProviders
	tabFilesystems
	tabAgents
	tabCount
)

var tabNames = []string{"overview", "timeline", "talk", "requests", "mcps", "providers", "filesystems", "agents"}

// version is stamped at build time with -ldflags "-X main.version=...".
var version = "dev"

type row struct {
	id      string
	cells   []string
	enabled bool
	done    bool
	note    string
	noteOK  bool
}

type turn struct {
	role string // "you" | "pip"
	text string
}

type pickerRow struct {
	label  string
	header bool
	note   string
}

// treeRow is a flattened node of the overview connections tree.
type treeRow struct {
	group   bool   // true for a collapsible group header
	key     string // group key (for expand state)
	label   string
	detail  string
	enabled bool
	tab     tab // section an entry jumps to
	idx     int // entry index within its group (to place the cursor)
}

type model struct {
	cfg    *Config
	api    *API
	width  int
	height int
	active tab
	cursor int

	snap         *Snapshot
	online       bool
	status       string
	isErr        bool
	detected     map[string]bool
	workspace    string
	contextLimit int

	expanded map[string]bool
	tlIdx    int

	turns       []turn
	chats       map[string][]turn
	talkID      string
	talkInput   textinput.Model
	talkFocused bool

	pickerOpen    bool
	pickerLoading bool
	pickerRows    []pickerRow
	pickerIdx     int
	talkBusy      bool
	talkCh        chan string

	blink      bool
	blinkPhase int

	formOpen bool
	fields   []string
	values   []string
	fieldIdx int
	input    textinput.Model
}

type snapshotMsg struct {
	snap *Snapshot
	err  error
}
type healthMsg struct{ ok bool }
type actionMsg struct {
	text string
	err  error
}
type talkTokenMsg string
type talkDoneMsg struct{ err error }
type providerMsg struct {
	text      string
	workspace string
	ctx       int
	err       error
}
type modelsMsg struct {
	models      []string
	recommended []string
	err         error
}

func newModel() model {
	cfg := loadConfig()
	ti := textinput.New()
	ti.CharLimit = 200
	ti.Width = 50
	talkIn := textinput.New()
	talkIn.CharLimit = 300
	talkIn.Width = 70
	talkIn.Placeholder = "ask about your projects…"
	m := model{
		cfg:       cfg,
		api:       NewAPI(cfg.API, cfg.DeviceKey),
		input:     ti,
		talkInput: talkIn,
		status:    "starting…",
		expanded:  map[string]bool{},
		chats:     map[string][]turn{},
	}
	commands := make([]string, 0, len(cfg.Agents))
	for _, a := range cfg.Agents {
		commands = append(commands, a.Command)
	}
	m.detected = Detected(commands)
	if t := os.Getenv("PTYPE_TAB"); t != "" {
		for i, name := range tabNames {
			if name == t {
				m.active = tab(i)
			}
		}
	}
	return m
}

func (m model) Init() tea.Cmd { return tea.Batch(m.refreshCmd(), m.healthCmd(), m.pushProviderCmd(), blinkCmd()) }

func (m model) activeProvider() (Provider, bool) {
	for _, p := range m.cfg.Providers {
		if p.Enabled {
			return p, true
		}
	}
	if len(m.cfg.Providers) > 0 {
		return m.cfg.Providers[0], true
	}
	return Provider{}, false
}

func (m *model) setActiveProvider(i int) {
	for j := range m.cfg.Providers {
		m.cfg.Providers[j].Enabled = j == i
	}
	m.cfg.save()
}

func (m model) activeProviderIndex() int {
	for i, p := range m.cfg.Providers {
		if p.Enabled {
			return i
		}
	}
	if len(m.cfg.Providers) > 0 {
		return 0
	}
	return -1
}

func firstSelectable(rows []pickerRow, from int) int {
	for i := from; i < len(rows); i++ {
		if !rows[i].header {
			return i
		}
	}
	return 0
}

func nextSelectable(rows []pickerRow, from int) int {
	for i := from + 1; i < len(rows); i++ {
		if !rows[i].header {
			return i
		}
	}
	return from
}

func prevSelectable(rows []pickerRow, from int) int {
	for i := from - 1; i >= 0; i-- {
		if !rows[i].header {
			return i
		}
	}
	return from
}

// pickerSelect applies the chosen model to the active provider and switches.
func (m model) pickerSelect() (tea.Model, tea.Cmd) {
	if m.pickerIdx < 0 || m.pickerIdx >= len(m.pickerRows) || m.pickerRows[m.pickerIdx].header {
		return m, nil
	}
	model := m.pickerRows[m.pickerIdx].label
	if i := m.activeProviderIndex(); i >= 0 {
		m.cfg.Providers[i].Model = model
		m.cfg.save()
	}
	m.pickerOpen = false
	m.status = "switching to " + model + "…"
	return m, m.pushProviderCmd()
}

func (m model) pushProviderCmd() tea.Cmd {
	p, ok := m.activeProvider()
	if !ok {
		return nil
	}
	kind := p.Kind
	if kind == "" {
		kind = "ollama"
	}
	return func() tea.Msg {
		ws, ctx, err := m.api.SetProvider(kind, p.BaseURL, p.Model, p.APIKey)
		if err != nil {
			return providerMsg{text: "provider unreachable: " + err.Error(), err: err}
		}
		return providerMsg{text: "provider active: " + p.Name + " · " + kind + " " + p.Model, workspace: ws, ctx: ctx}
	}
}

func (m model) fetchModelsCmd() tea.Cmd {
	return func() tea.Msg {
		models, rec, err := m.api.Models()
		return modelsMsg{models: models, recommended: rec, err: err}
	}
}

func (m model) clearCmd() tea.Cmd {
	return func() tea.Msg {
		if err := m.api.ClearAll(); err != nil {
			return actionMsg{"clear failed: " + err.Error(), err}
		}
		return actionMsg{"cleared all projects and tasks", nil}
	}
}

func (m model) runAllCmd() tea.Cmd {
	if m.snap == nil {
		return nil
	}
	pending := m.snap.PendingRequests()
	ids := make([]string, 0, len(pending))
	for _, t := range pending {
		ids = append(ids, t.ID)
	}
	if len(ids) == 0 {
		return func() tea.Msg { return actionMsg{"nothing pending", nil} }
	}
	return func() tea.Msg {
		n := 0
		for _, id := range ids {
			if _, err := m.api.Run(id); err == nil {
				n++
			}
		}
		return actionMsg{fmt.Sprintf("ran %d tasks", n), nil}
	}
}

func (m model) refreshCmd() tea.Cmd {
	return func() tea.Msg {
		snap, err := m.api.Snapshot()
		return snapshotMsg{snap, err}
	}
}
func (m model) healthCmd() tea.Cmd { return func() tea.Msg { return healthMsg{m.api.Healthy()} } }
func (m model) runCmd(id string) tea.Cmd {
	return func() tea.Msg {
		text, err := m.api.Run(id)
		if err != nil {
			return actionMsg{"run failed: " + err.Error(), err}
		}
		return actionMsg{"agent finished: " + truncate(text, 60), nil}
	}
}

const talkSystem = "You are Pip, a concise companion that knows the user's projects. Answer in one or two short sentences of plain prose. No emoji."

const instrumentInstruction = `

You may create requests, but ONLY when the user explicitly asks you to create, add, or plan work — including referential asks like "add that as a request". When you do, you MUST append a machine block at the very end of your reply, on its own lines, exactly:
[instrument]{"requests":[{"project_id":"<id>","title":"<short title>"}]}[/instrument]
Never say you added, created or filed a request unless you ALSO emit this block. The title must name the concrete piece of work (e.g. "Add a second bridge"), never just the project name. Use only project ids from the state above.
For every other message, do NOT emit the block, and do NOT claim to have changed anything — just answer and refer to the relevant projects and tasks.`

// wantsInstrument is a conservative gate: only enable request-creation when the
// user's message actually asks for it (including referential phrases).
func wantsInstrument(q string) bool {
	l := strings.ToLower(strings.TrimSpace(q))
	lead := l
	if i := strings.IndexAny(l, " ,:;!"); i >= 0 {
		lead = l[:i]
	}
	for _, v := range []string{"add", "create", "file", "schedule", "plan", "make", "turn", "put", "break"} {
		if lead == v {
			return true
		}
	}
	for _, kw := range []string{
		"add that", "add it", "add this", "add those", "add them", "add one",
		"as a request", "as a task", "into a request", "into a task",
		"a request for", "a task for", "make it a request", "make that a request",
		"turn that into", "turn it into", "new request", "new task",
		"break down", "plan out",
	} {
		if strings.Contains(l, kw) {
			return true
		}
	}
	return false
}

func (m *model) streamTalk(prompt, system string, numPredict int) tea.Cmd {
	m.talkBusy = true
	ch := make(chan string, 64)
	m.talkCh = ch
	go func() {
		defer close(ch)
		_ = m.api.Summarize(prompt, system, numPredict, func(t string) { ch <- t })
	}()
	return waitForToken(ch)
}

func (m *model) startTalk() tea.Cmd {
	m.turns = []turn{{role: "pip", text: ""}}
	return m.streamChat([]ChatMsg{{Role: "user", Content: m.summaryPrompt()}}, talkSystem, 300)
}

// streamChat sends the whole conversation so the model keeps its memory.
func (m *model) streamChat(messages []ChatMsg, system string, numPredict int) tea.Cmd {
	m.talkBusy = true
	ch := make(chan string, 64)
	m.talkCh = ch
	go func() {
		defer close(ch)
		_ = m.api.StreamChat(messages, system, numPredict, func(t string) { ch <- t })
	}()
	return waitForToken(ch)
}

// talkTabIDs is the ordered list of conversation tabs: the shared "general"
// tab first, then one per project.
func (m model) talkTabIDs() []string {
	ids := []string{""}
	if m.snap != nil {
		for _, p := range m.snap.Projects {
			ids = append(ids, p.ID)
		}
	}
	return ids
}

func (m model) talkLabel(id string) string {
	if id == "" {
		return "general"
	}
	if p := m.projectByID(id); p != nil {
		return p.Title
	}
	return id
}

// switchTalk saves the current conversation and loads another project's.
func (m *model) switchTalk(id string) {
	if m.talkID == id {
		return
	}
	m.chats[m.talkID] = m.turns
	m.talkID = id
	m.turns = m.chats[id]
	m.talkBusy = false
	m.focusTalk()
}

// cycleTalk moves to the next/previous conversation tab.
func (m *model) cycleTalk(forward bool) tea.Cmd {
	ids := m.talkTabIDs()
	if len(ids) == 0 {
		return nil
	}
	cur := 0
	for i, id := range ids {
		if id == m.talkID {
			cur = i
		}
	}
	next := cur + 1
	if !forward {
		next = cur - 1 + len(ids)
	}
	next %= len(ids)
	m.switchTalk(ids[next])
	return m.maybeTalk()
}

// parseNewRequest extracts a title from explicit phrasings like
// "add a request to remaster the album", so it works without the model.
func parseNewRequest(q string) (string, bool) {
	l := strings.ToLower(q)
	patterns := []string{
		"add a request to ", "add a task to ", "create a request to ", "create a task to ",
		"add a request: ", "add a task: ", "new request: ", "new task: ",
		"add a request for ", "add a task for ", "add a request ", "add a task ",
	}
	for _, p := range patterns {
		if i := strings.Index(l, p); i >= 0 {
			title := strings.TrimSpace(q[i+len(p):])
			title = strings.TrimRight(title, ".!?")
			if title != "" {
				return title, true
			}
		}
	}
	return "", false
}

func (m *model) askQuestion() tea.Cmd {
	q := strings.TrimSpace(m.talkInput.Value())
	if q == "" {
		return nil
	}
	m.talkInput.SetValue("")
	if strings.HasPrefix(q, "/") {
		return m.runCommand(q)
	}
	if title, ok := parseNewRequest(q); ok {
		m.turns = append(m.turns, turn{role: "you", text: q}, turn{role: "cue", text: fmt.Sprintf("created a request titled “%s”", title)})
		return m.instrumentCmd(Instrumentation{Requests: []NewRequest{{Title: title}}})
	}
	// Real multi-turn memory: send the whole conversation so far.
	hist := make([]ChatMsg, 0, len(m.turns)+1)
	for _, t := range m.turns {
		if t.text == "" || t.role == "cue" {
			continue
		}
		role := "assistant"
		if t.role == "you" {
			role = "user"
		}
		hist = append(hist, ChatMsg{Role: role, Content: t.text})
	}
	hist = append(hist, ChatMsg{Role: "user", Content: q})
	m.turns = append(m.turns, turn{role: "you", text: q}, turn{role: "pip", text: ""})
	system := talkSystem + "\n\n" + m.stateContext()
	if wantsInstrument(q) {
		system += instrumentInstruction
	}
	return m.streamChat(hist, system, 400)
}

// Instrumentation is what the model asks the console to do.
type Instrumentation struct {
	Requests []NewRequest `json:"requests"`
}

func (m model) instrumentCmd(inst Instrumentation) tea.Cmd {
	return func() tea.Msg {
		if len(inst.Requests) == 0 {
			return nil
		}
		c, err := m.api.CreateRequests(inst.Requests)
		if err != nil {
			return actionMsg{"instrument failed: " + err.Error(), err}
		}
		return actionMsg{fmt.Sprintf("instrumented %d request(s)", c), nil}
	}
}

// runCommand handles /new, /mcp and /plan typed into the ask box.
func (m *model) runCommand(q string) tea.Cmd {
	fields := strings.SplitN(strings.TrimSpace(q[1:]), " ", 2)
	verb := fields[0]
	arg := ""
	if len(fields) > 1 {
		arg = strings.TrimSpace(fields[1])
	}
	switch verb {
	case "new", "add", "request":
		pid, title := "", arg
		if i := strings.Index(arg, "|"); i >= 0 {
			pid, title = strings.TrimSpace(arg[:i]), strings.TrimSpace(arg[i+1:])
		}
		if title == "" {
			m.turns = append(m.turns, turn{"you", q}, turn{"cue", "usage: /new <title>  or  /new <project-id> | <title>"})
			return nil
		}
		m.turns = append(m.turns, turn{"you", q}, turn{"cue", fmt.Sprintf("created a request titled “%s”", title)})
		return m.instrumentCmd(Instrumentation{Requests: []NewRequest{{ProjectID: pid, Title: title}}})
	case "plan":
		if arg == "" {
			m.turns = append(m.turns, turn{"you", q}, turn{"cue", "usage: /plan <goal>"})
			return nil
		}
		m.turns = append(m.turns, turn{"you", q}, turn{"pip", ""})
		return m.streamTalk(m.planPrompt(arg), talkSystem+instrumentInstruction, 700)
	default:
		m.turns = append(m.turns, turn{"you", q}, turn{"cue", "unknown command — try /new or /plan"})
		return nil
	}
}

func (m model) planPrompt(goal string) string {
	return m.stateContext() +
		"\n\nBreak the goal below into a small set of concrete requests (2-5) for the projects above, using their ids. Then append the instrument block.\nGoal: " + goal
}

// parseInstrument pulls the machine block out of a reply, returning the clean
// text and the parsed instrumentation.
// firstJSONObject returns the first balanced {...} object in s (string-aware).
func firstJSONObject(s string) (obj string, start, end int, ok bool) {
	for i := 0; i < len(s); i++ {
		if s[i] != '{' {
			continue
		}
		depth := 0
		inStr := false
		esc := false
		for j := i; j < len(s); j++ {
			c := s[j]
			if inStr {
				switch {
				case esc:
					esc = false
				case c == '\\':
					esc = true
				case c == '"':
					inStr = false
				}
				continue
			}
			switch c {
			case '"':
				inStr = true
			case '{':
				depth++
			case '}':
				depth--
				if depth == 0 {
					return s[i : j+1], i, j + 1, true
				}
			}
		}
	}
	return "", 0, 0, false
}

// parseInstrument pulls the machine block out of a reply, returning the clean
// text and the parsed instrumentation. It tolerates a missing closing tag,
// fenced blocks, and bare JSON objects.
func parseInstrument(s string) (string, Instrumentation, bool) {
	var inst Instrumentation
	for _, tag := range []string{"[instrument]", "```instrument"} {
		i := strings.Index(s, tag)
		if i < 0 {
			continue
		}
		rest := s[i+len(tag):]
		obj, _, oend, ok := firstJSONObject(rest)
		if !ok || json.Unmarshal([]byte(obj), &inst) != nil {
			continue
		}
		clean := strings.TrimSpace(s[:i] + rest[oend:])
		clean = strings.TrimSpace(strings.ReplaceAll(clean, "[/instrument]", ""))
		clean = strings.TrimSpace(strings.ReplaceAll(clean, "```", ""))
		return clean, inst, true
	}
	// Any bare JSON object that names requests or mcp.
	for i := 0; i < len(s); {
		if s[i] != '{' {
			i++
			continue
		}
		obj, _, oend, ok := firstJSONObject(s[i:])
		if !ok {
			break
		}
		var probe map[string]json.RawMessage
		if json.Unmarshal([]byte(obj), &probe) == nil && probe["requests"] != nil {
			if json.Unmarshal([]byte(obj), &inst) == nil {
				clean := strings.TrimSpace(s[:i] + s[i+oend:])
				return clean, inst, true
			}
		}
		i += oend
	}
	return s, inst, false
}

func (m *model) focusTalk() {
	m.talkFocused = true
	m.talkInput.Focus()
}

func (m *model) focusIfTalk() {
	if m.active == tabTalk {
		m.focusTalk()
	}
}

func waitForToken(ch <-chan string) tea.Cmd {
	return func() tea.Msg {
		t, ok := <-ch
		if !ok {
			return talkDoneMsg{}
		}
		return talkTokenMsg(t)
	}
}

func (m model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width, m.height = msg.Width, msg.Height
		return m, nil
	case blinkMsg:
		m.blinkPhase++
		m.blink = m.blinkPhase%9 == 0
		return m, blinkCmd()
	case healthMsg:

		m.online = msg.ok
		return m, nil
	case snapshotMsg:
		if msg.err != nil {
			m.isErr, m.status = true, "device unreachable: "+msg.err.Error()
			return m, nil
		}
		m.isErr, m.snap, m.status = false, msg.snap, "synced"
		// Keep per-project conversations valid as projects come and go.
		if m.chats == nil {
			m.chats = map[string][]turn{}
		}
		if m.talkID != "" && m.projectByID(m.talkID) == nil {
			m.talkID = ""
			m.turns = m.chats[""]
		}
		// If we opened straight onto the talk tab, kick off the summary.
		if m.active == tabTalk && len(m.turns) == 0 && !m.talkBusy {
			m.focusTalk()
			return m, m.startTalk()
		}
		return m, nil
	case actionMsg:
		m.isErr = msg.err != nil
		m.status = msg.text
		if msg.err == nil {
			return m, m.refreshCmd()
		}
		return m, nil
	case talkTokenMsg:
		if n := len(m.turns); n > 0 {
			m.turns[n-1].text += string(msg)
		}
		return m, waitForToken(m.talkCh)
	case talkDoneMsg:
		m.talkBusy = false
		if msg.err != nil {
			m.isErr, m.status = true, "answer failed: "+msg.err.Error()
			return m, nil
		}
		m.status = "answered"
		if n := len(m.turns) - 1; n >= 0 {
			clean, inst, ok := parseInstrument(m.turns[n].text)
			if ok {
				m.turns[n].text = clean
			}
			if ok && len(inst.Requests) > 0 {
				titles := make([]string, 0, len(inst.Requests))
				for _, r := range inst.Requests {
					titles = append(titles, r.Title)
					m.turns = append(m.turns, turn{role: "cue", text: fmt.Sprintf("created a request titled “%s”", r.Title)})
				}
				if strings.TrimSpace(m.turns[n].text) == "" {
					m.turns[n].text = fmt.Sprintf("Filed %d request(s): %s", len(titles), strings.Join(titles, ", "))
				}
				return m, m.instrumentCmd(inst)
			}
			// The model claimed it filed something but emitted no block.
			if !ok {
				low := strings.ToLower(m.turns[n].text)
				if strings.Contains(low, "request added") || strings.Contains(low, "added a request") || strings.Contains(low, "added that") || strings.Contains(low, "filed") {
					m.turns = append(m.turns, turn{role: "cue", text: "the model said it filed a request but sent none — use /new <title>, or try again"})
					m.isErr = true
					m.status = "no request emitted"
				}
			}
			if strings.TrimSpace(m.turns[n].text) == "" {
				m.turns[n].text = "(the model returned nothing — try again, or switch model with m)"
				m.isErr = true
				m.status = "empty reply"
			}
		}
		return m, nil
	case providerMsg:
		m.isErr = msg.err != nil
		m.status = msg.text
		if msg.workspace != "" {
			m.workspace = msg.workspace
		}
		if msg.ctx > 0 {
			m.contextLimit = msg.ctx
		}
		return m, nil
	case modelsMsg:
		m.pickerLoading = false
		if msg.err != nil || len(msg.models) == 0 {
			m.pickerOpen = false
			m.isErr = true
			m.status = "no models from the active provider"
			if msg.err != nil {
				m.status = "models failed: " + msg.err.Error()
			}
			return m, nil
		}
		local := map[string]bool{}
		for _, mo := range msg.models {
			local[mo] = true
		}
		var rows []pickerRow
		if len(msg.recommended) > 0 {
			rows = append(rows, pickerRow{label: "recommended", header: true})
			for _, mo := range msg.recommended {
				note := "download"
				if local[mo] {
					note = "local"
				}
				rows = append(rows, pickerRow{label: mo, note: note})
			}
		}
		rows = append(rows, pickerRow{label: "your models", header: true})
		for _, mo := range msg.models {
			rows = append(rows, pickerRow{label: mo})
		}
		m.pickerRows = rows
		m.pickerIdx = firstSelectable(rows, 0)
		return m, nil
	case tea.KeyMsg:
		return m.handleKey(msg)
	}
	return m, nil
}

func (m model) handleKey(key tea.KeyMsg) (tea.Model, tea.Cmd) {
	if m.formOpen {
		return m.handleForm(key)
	}
	if m.pickerOpen {
		switch key.String() {
		case "esc", "q":
			m.pickerOpen = false
		case "up", "k":
			m.pickerIdx = prevSelectable(m.pickerRows, m.pickerIdx)
		case "down", "j":
			m.pickerIdx = nextSelectable(m.pickerRows, m.pickerIdx)
		case "enter":
			return m.pickerSelect()
		}
		return m, nil
	}

	// The talk input owns the keyboard while it is focused.
	if m.active == tabTalk && m.talkFocused {
		switch key.String() {
		case "ctrl+c":
			return m, tea.Quit
		case "esc":
			m.talkFocused = false
			m.talkInput.Blur()
			return m, nil
		case "enter":
			return m, m.askQuestion()
		case "tab":
			m.talkFocused = false
			m.talkInput.Blur()
			m.active = (m.active + 1) % tabCount
			m.cursor = 0
			return m, m.maybeTalk()
		case "shift+tab":
			m.talkFocused = false
			m.talkInput.Blur()
			m.active = (m.active + tabCount - 1) % tabCount
			m.cursor = 0
			return m, m.maybeTalk()
		case "[", "]":
			if !m.talkBusy {
				return m, m.cycleTalk(key.String() == "]")
			}
			return m, nil
		default:
			var cmd tea.Cmd
			m.talkInput, cmd = m.talkInput.Update(key)
			return m, cmd
		}
	}

	switch key.String() {
	case "q", "ctrl+c":
		return m, tea.Quit
	case "tab":
		m.active = (m.active + 1) % tabCount
		m.cursor = 0
		m.focusIfTalk()
		return m, m.maybeTalk()
	case "shift+tab":
		m.active = (m.active + tabCount - 1) % tabCount
		m.cursor = 0
		m.focusIfTalk()
		return m, m.maybeTalk()
	case "1", "2", "3", "4", "5", "6", "7", "8":
		m.active = tab(int(key.String()[0] - '1'))
		m.cursor = 0
		m.focusIfTalk()
		return m, m.maybeTalk()
	case "m":
		if m.active == tabProviders {
			m.pickerOpen = true
			m.pickerLoading = true
			m.status = "loading models…"
			return m, m.fetchModelsCmd()
		}
	case "i":
		if m.active == tabTalk {
			m.focusTalk()
		}
	case "[":
		if m.active == tabTalk && !m.talkBusy {
			return m, m.cycleTalk(false)
		}
	case "]":
		if m.active == tabTalk && !m.talkBusy {
			return m, m.cycleTalk(true)
		}
	case "left", "h":
		if m.active == tabTimeline && m.tlIdx > 0 {
			m.tlIdx--
		}
	case "right", "l":
		if m.active == tabTimeline && m.tlIdx < len(m.events())-1 {
			m.tlIdx++
		}
	case "r":
		if m.active == tabTalk {
			return m, m.startTalk()
		}
		m.status = "refreshing…"
		return m, tea.Batch(m.refreshCmd(), m.healthCmd())
	case "ctrl-r":
		m.status = "clearing everything…"
		return m, m.clearCmd()
	case "R":
		if m.active == tabRequests {
			m.status = "running all pending tasks…"
			return m, m.runAllCmd()
		}
	case "up", "k":
		if m.cursor > 0 {
			m.cursor--
		}
	case "down", "j":
		if m.cursor < m.listLen()-1 {
			m.cursor++
		}
	case " ":
		m.toggle()
	case "d":
		m.remove()
	case "a":
		m.startForm()
	case "enter":
		return m.enter()
	}
	return m, nil
}

// maybeTalk kicks off the summary the first time the talk tab is opened.
func (m *model) maybeTalk() tea.Cmd {
	if m.active == tabTalk && len(m.turns) == 0 && !m.talkBusy {
		m.focusTalk()
		return m.startTalk()
	}
	return nil
}

func (m model) handleForm(key tea.KeyMsg) (tea.Model, tea.Cmd) {
	switch key.String() {
	case "esc":
		m.formOpen = false
		m.input.Blur()
		m.status = "cancelled"
	case "enter":
		m.values[m.fieldIdx] = m.input.Value()
		m.fieldIdx++
		if m.fieldIdx >= len(m.fields) {
			cmd := m.commit()
			m.formOpen = false
			m.input.Blur()
			return m, cmd
		}
		m.input.SetValue("")
		m.input.Focus()
		return m, textinput.Blink
	default:
		var cmd tea.Cmd
		m.input, cmd = m.input.Update(key)
		return m, cmd
	}
	return m, nil
}

func fieldsFor(t tab) []string {
	switch t {
	case tabOverview:
		return []string{"project description", "due in hours", "buffer hours"}
	case tabRequests:
		return []string{"request title"}
	case tabMCPs:
		return []string{"name", "command"}
	case tabProviders:
		return []string{"name", "kind (ollama|openai)", "base url", "model", "api key"}
	case tabFilesystems:
		return []string{"name", "path"}
	case tabAgents:
		return []string{"name", "command"}
	}
	return nil
}

func (m *model) startForm() {
	fields := fieldsFor(m.active)
	if len(fields) == 0 {
		m.status = "nothing to add here"
		return
	}
	m.formOpen = true
	m.fields = fields
	m.values = make([]string, len(fields))
	m.fieldIdx = 0
	m.input.SetValue("")
	m.input.Focus()
	m.status = "new " + tabNames[m.active] + " entry"
}

func (m *model) commit() tea.Cmd {
	v := m.values
	switch m.active {
	case tabOverview:
		description := strings.TrimSpace(v[0])
		if description == "" {
			m.status = "cancelled"
			return nil
		}
		hours := 48
		if len(v) > 1 && strings.TrimSpace(v[1]) != "" {
			if h, err := strconv.Atoi(strings.TrimSpace(v[1])); err == nil {
				hours = h
			}
		}
		buffer := 10
		if len(v) > 2 && strings.TrimSpace(v[2]) != "" {
			if b, err := strconv.Atoi(strings.TrimSpace(v[2])); err == nil {
				buffer = b
			}
		}
		m.status = "creating project…"
		return func() tea.Msg {
			p, err := m.api.CreateProject(description, hours, buffer)
			if err != nil {
				return actionMsg{"project failed: " + err.Error(), err}
			}
			return actionMsg{fmt.Sprintf("created “%s” (%s)", p.Title, p.Code), nil}
		}
	case tabRequests:
		title := strings.TrimSpace(v[0])
		if title == "" {
			m.status = "cancelled"
			return nil
		}
		m.status = "creating request…"
		return func() tea.Msg {
			c, err := m.api.CreateRequests([]NewRequest{{Title: title}})
			if err != nil {
				return actionMsg{"request failed: " + err.Error(), err}
			}
			return actionMsg{fmt.Sprintf("created %d request(s)", c), nil}
		}
	case tabMCPs:
		m.cfg.MCPs = append(m.cfg.MCPs, MCP{Name: v[0], Command: v[1], Enabled: true})
	case tabProviders:
		kind := strings.TrimSpace(v[1])
		if kind != "openai" && kind != "anthropic" {
			kind = "ollama"
		}
		m.cfg.Providers = append(m.cfg.Providers, Provider{Name: v[0], Kind: kind, BaseURL: v[2], Model: v[3], APIKey: v[4], Enabled: true})
	case tabFilesystems:
		m.cfg.Filesystems = append(m.cfg.Filesystems, Filesystem{Name: v[0], Path: v[1], Enabled: true})
	case tabAgents:
		m.cfg.Agents = append(m.cfg.Agents, Agent{Name: v[0], Command: v[1], Enabled: true})
	}
	if err := m.cfg.save(); err != nil {
		m.isErr, m.status = true, "save failed: "+err.Error()
		return nil
	}
	m.isErr = false
	m.status = "added to " + tabNames[m.active]
	return nil
}

func (m *model) toggle() {
	if m.active == tabOverview {
		tree := m.overviewTree()
		if m.cursor < len(tree) && tree[m.cursor].group {
			m.expanded[tree[m.cursor].key] = !m.expanded[tree[m.cursor].key]
		}
		return
	}
	if m.cursor >= len(m.rows()) {
		return
	}
	switch m.active {
	case tabMCPs:
		m.cfg.MCPs[m.cursor].Enabled = !m.cfg.MCPs[m.cursor].Enabled
	case tabProviders:
		m.cfg.Providers[m.cursor].Enabled = !m.cfg.Providers[m.cursor].Enabled
	case tabFilesystems:
		m.cfg.Filesystems[m.cursor].Enabled = !m.cfg.Filesystems[m.cursor].Enabled
	case tabAgents:
		m.cfg.Agents[m.cursor].Enabled = !m.cfg.Agents[m.cursor].Enabled
	default:
		return
	}
	m.cfg.save()
}

func (m *model) remove() {
	if m.active == tabOverview || m.cursor >= len(m.rows()) {
		return
	}
	switch m.active {
	case tabMCPs:
		m.cfg.MCPs = append(m.cfg.MCPs[:m.cursor], m.cfg.MCPs[m.cursor+1:]...)
	case tabProviders:
		m.cfg.Providers = append(m.cfg.Providers[:m.cursor], m.cfg.Providers[m.cursor+1:]...)
	case tabFilesystems:
		m.cfg.Filesystems = append(m.cfg.Filesystems[:m.cursor], m.cfg.Filesystems[m.cursor+1:]...)
	case tabAgents:
		m.cfg.Agents = append(m.cfg.Agents[:m.cursor], m.cfg.Agents[m.cursor+1:]...)
	default:
		return
	}
	if m.cursor > 0 {
		m.cursor--
	}
	m.cfg.save()
}

func (m model) enter() (tea.Model, tea.Cmd) {
	if m.active == tabOverview {
		tree := m.overviewTree()
		if m.cursor < len(tree) {
			node := tree[m.cursor]
			if node.group {
				m.expanded[node.key] = !m.expanded[node.key]
			} else {
				m.active = node.tab
				m.cursor = node.idx
			}
		}
		return m, nil
	}
	if m.active == tabRequests {
		rows := m.rows()
		if m.cursor < len(rows) {
			m.status = "running the agent on " + rows[m.cursor].id + "…"
			return m, m.runCmd(rows[m.cursor].id)
		}
		return m, nil
	}
	if m.active == tabProviders && m.cursor < len(m.cfg.Providers) {
		m.setActiveProvider(m.cursor)
		m.status = "switching provider…"
		return m, m.pushProviderCmd()
	}
	m.toggle()
	return m, nil
}

func (m model) listLen() int {
	if m.active == tabOverview {
		return len(m.overviewTree())
	}
	return len(m.rows())
}

func (m model) rows() []row {
	switch m.active {
	case tabRequests:
		if m.snap == nil {
			return nil
		}
		var pending, done []row
		for _, p := range m.snap.Projects {
			for _, t := range p.Todos {
				r := row{
					id:      t.ID,
					cells:   []string{t.ID, t.Title, p.ID, p.Title, t.State, estLabel(t.Estimate)},
					enabled: t.State == "timely",
					done:    t.State == "done",
					note:    t.State,
					noteOK:  t.State != "overdue",
				}
				if r.done {
					done = append(done, r)
				} else {
					pending = append(pending, r)
				}
			}
		}
		return append(pending, done...)
	case tabMCPs:
		out := make([]row, 0, len(m.cfg.MCPs))
		for _, x := range m.cfg.MCPs {
			out = append(out, row{id: x.Name, cells: []string{x.Name, x.Command}, enabled: x.Enabled})
		}
		return out
	case tabProviders:
		out := make([]row, 0, len(m.cfg.Providers))
		for _, x := range m.cfg.Providers {
			note := ""
			if x.Enabled {
				note = "◈ active"
			}
			kind := x.Kind
			if kind == "" {
				kind = "ollama"
			}
			out = append(out, row{id: x.Name, cells: []string{x.Name, kind, x.BaseURL, x.Model}, enabled: x.Enabled, note: note, noteOK: true})
		}
		return out
	case tabFilesystems:
		out := make([]row, 0, len(m.cfg.Filesystems))
		for _, x := range m.cfg.Filesystems {
			out = append(out, row{id: x.Name, cells: []string{x.Name, x.Path}, enabled: x.Enabled})
		}
		return out
	case tabAgents:
		out := make([]row, 0, len(m.cfg.Agents))
		for _, x := range m.cfg.Agents {
			found := m.detected[x.Command]
			note := "not installed"
			if found {
				note = "on PATH"
			}
			out = append(out, row{id: x.Name, cells: []string{x.Name, x.Command}, enabled: x.Enabled, note: note, noteOK: found})
		}
		return out
	}
	return nil
}

func (m model) threadFor(todoID string) *Thread {
	if m.snap == nil {
		return nil
	}
	for i := range m.snap.Threads {
		if m.snap.Threads[i].TodoID == todoID {
			return &m.snap.Threads[i]
		}
	}
	return nil
}

func (m model) projectByID(id string) *Project {
	if m.snap == nil {
		return nil
	}
	for i := range m.snap.Projects {
		if m.snap.Projects[i].ID == id {
			return &m.snap.Projects[i]
		}
	}
	return nil
}

func (m model) overviewTree() []treeRow {
	var out []treeRow
	group := func(key, label string, count int, entries []treeRow) {
		out = append(out, treeRow{group: true, key: key, label: label, detail: fmt.Sprintf("%d", count)})
		if m.expanded[key] {
			out = append(out, entries...)
		}
	}
	var mcps, provs, fss, ags []treeRow
	for i, x := range m.cfg.MCPs {
		mcps = append(mcps, treeRow{label: x.Name, detail: x.Command, enabled: x.Enabled, tab: tabMCPs, idx: i})
	}
	for i, x := range m.cfg.Providers {
		provs = append(provs, treeRow{label: x.Name, detail: x.BaseURL, enabled: x.Enabled, tab: tabProviders, idx: i})
	}
	for i, x := range m.cfg.Filesystems {
		fss = append(fss, treeRow{label: x.Name, detail: x.Path, enabled: x.Enabled, tab: tabFilesystems, idx: i})
	}
	for i, x := range m.cfg.Agents {
		detail := x.Command
		if !m.detected[x.Command] {
			detail += " (not installed)"
		}
		ags = append(ags, treeRow{label: x.Name, detail: detail, enabled: x.Enabled, tab: tabAgents, idx: i})
	}
	group("mcps", "mcp servers", len(mcps), mcps)
	group("providers", "providers", len(provs), provs)
	group("filesystems", "filesystems", len(fss), fss)
	group("agents", "agents", len(ags), ags)
	return out
}

// stateContext summarises the live ledger for grounding the model.
func (m model) stateContext() string { return m.stateContextFor(m.talkID) }

// stateContextFor grounds the model, focusing on one project when a project
// tab is open. Descriptions are included so it understands what each is really
// about, not just the title.
func (m model) stateContextFor(focus string) string {
	if m.snap == nil {
		return "No project data is available yet."
	}
	var b strings.Builder
	if focus != "" {
		if p := m.projectByID(focus); p != nil {
			fmt.Fprintf(&b, "We're talking about the project “%s” (%s).\n", p.Title, p.ID)
			if p.Description != "" {
				fmt.Fprintf(&b, "Its brief: %s\n", p.Description)
			}
		}
	}
	b.WriteString("Here is my current state:\n")
	for _, p := range m.snap.Projects {
		done, overdue := 0, 0
		var open []string
		for _, t := range p.Todos {
			switch t.State {
			case "done":
				done++
			case "overdue":
				overdue++
				open = append(open, t.Title)
			default:
				open = append(open, t.Title)
			}
		}
		fmt.Fprintf(&b, "- %s (%s)", p.Title, p.ID)
		if p.Description != "" {
			fmt.Fprintf(&b, " — %s", clip(p.Description, 200))
		}
		fmt.Fprintf(&b, ": %d/%d done, %d overdue. Open: %s\n", done, len(p.Todos), overdue, strings.Join(open, ", "))
	}
	return b.String()
}

func (m model) summaryPrompt() string {
	return m.stateContext() + "\nSummarize what is happening across my projects and what I should pay attention to."
}

// questionPrompt grounds a follow-up question in the ledger and the chat so far.
func (m model) questionPrompt(q string) string {
	var b strings.Builder
	b.WriteString(m.stateContext())
	if len(m.turns) > 1 {
		b.WriteString("\n\nWe've been talking:\n")
		start := len(m.turns) - 5
		if start < 0 {
			start = 0
		}
		for _, t := range m.turns[start:] {
			who := "me"
			if t.role == "pip" {
				who = "you"
			}
			if t.text != "" {
				fmt.Fprintf(&b, "%s: %s\n", who, clip(t.text, 240))
			}
		}
	}
	fmt.Fprintf(&b, "\nQuestion: %s\nAnswer in one or two short sentences.", q)
	return b.String()
}

// ---- view ----

const (
	sidebarW = 22
	minInsp  = 34
)

func (m model) View() string {
	if m.width == 0 || m.height == 0 {
		return "loading…"
	}
	body := m.height - 2
	if body < 5 {
		body = 5
	}
	inspW := m.width / 3
	if inspW < minInsp {
		inspW = minInsp
	}
	if inspW > 46 {
		inspW = 46
	}
	contentW := m.width - sidebarW - inspW
	if contentW < 24 {
		contentW = 24
		inspW = m.width - sidebarW - contentW
		if inspW < 16 {
			inspW = 16
		}
	}

	left := m.pane("sections", m.sidebarLines(body-2), sidebarW, body, colFaint)
	mid := m.pane(tabNames[m.active], m.contentLines(contentW-2, body-4), contentW, body, colMint)
	right := m.pane("inspector", m.inspectorLines(inspW-2), inspW, body, colSky)

	grid := lipgloss.JoinHorizontal(lipgloss.Top, left, mid, right)
	frame := m.header() + "\n" + grid + "\n" + m.footer()
	if m.formOpen {
		frame = m.overlayModal(frame, m.modalView())
	} else if m.pickerOpen {
		frame = m.overlayModal(frame, m.pickerView())
	}
	return frame
}

// overlayModal composites a modal box over the centre of the frame.
func (m model) overlayModal(frame string, modal string) string {
	mlines := strings.Split(modal, "\n")
	mw := lipgloss.Width(mlines[0])
	mh := len(mlines)
	x := (m.width - mw) / 2
	y := (m.height - mh) / 2
	if x < 0 {
		x = 0
	}
	if y < 0 {
		y = 0
	}
	base := strings.Split(frame, "\n")
	for i, ml := range mlines {
		row := y + i
		if row < 0 || row >= len(base) {
			continue
		}
		base[row] = spliceLine(base[row], x, ml, mw)
	}
	return strings.Join(base, "\n")
}

// ansiSlice returns the visible columns [start,end) of a styled line, keeping
// the ANSI escape sequences it passes through so colours survive.
func ansiSlice(s string, start, end int) string {
	var b strings.Builder
	col := 0
	for i := 0; i < len(s); {
		if s[i] == 0x1b {
			j := i + 1
			for j < len(s) && !((s[j] >= 'A' && s[j] <= 'Z') || (s[j] >= 'a' && s[j] <= 'z')) {
				j++
			}
			if j < len(s) {
				j++
			}
			b.WriteString(s[i:j])
			i = j
			continue
		}
		r, size := utf8.DecodeRuneInString(s[i:])
		if col >= start && col < end {
			b.WriteRune(r)
		}
		col++
		i += size
	}
	return b.String()
}

// spliceLine replaces visible columns [x, x+mw) of a styled line with modal.
func spliceLine(line string, x int, modal string, mw int) string {
	before := ansiSlice(line, 0, x)
	after := ansiSlice(line, x+mw, 1<<30)
	return before + "\x1b[0m" + modal + "\x1b[0m" + after
}

func displayKind(k string) string {
	if k == "" {
		return "ollama"
	}
	return k
}

func pickerNoteSuffix(note string) string {
	if note == "" {
		return ""
	}
	return "  · " + note
}

func (m model) pickerView() string {
	p, _ := m.activeProvider()
	var lines []string
	lines = append(lines, sectionStyle.Render("models")+dim.Render("   "+p.Name+" · "+displayKind(p.Kind)))
	lines = append(lines, "")
	if m.pickerLoading {
		lines = append(lines, dim.Render("  loading from "+p.BaseURL+" …"))
	} else {
		rows := m.pickerRows
		max := 16
		lo, hi := 0, len(rows)
		if hi > max {
			hi = max
		}
		if m.pickerIdx >= max {
			lo = m.pickerIdx - max + 1
			hi = lo + max
			if hi > len(rows) {
				hi = len(rows)
			}
		}
		selected := 0
		for i := lo; i < hi; i++ {
			r := rows[i]
			if r.header {
				if selected > 0 {
					lines = append(lines, "")
				}
				lines = append(lines, sectionStyle.Render("  "+r.label))
				continue
			}
			selected++
			mark := "    "
			line := mark + r.label
			if r.note != "" {
				line += "  " + dim.Render("· "+r.note)
			}
			if i == m.pickerIdx {
				line = selectedRow.Render("  › " + r.label + pickerNoteSuffix(r.note))
			}
			lines = append(lines, line)
		}
	}
	lines = append(lines, "", dim.Render("↑↓ choose · enter switch · esc cancel"))
	return lipgloss.NewStyle().
		Border(lipgloss.RoundedBorder()).
		BorderForeground(colSky).
		Padding(1, 2).
		Render(strings.Join(lines, "\n"))
}

func (m model) modalView() string {
	var lines []string
	lines = append(lines, sectionStyle.Render("new "+tabNames[m.active])+dim.Render("   esc to cancel"))
	lines = append(lines, "")
	for i, f := range m.fields {
		if i == m.fieldIdx {
			lines = append(lines, fmt.Sprintf("%-15s %s", f, m.input.View()))
		} else {
			v := m.values[i]
			if v == "" {
				v = dim.Render("—")
			}
			lines = append(lines, fmt.Sprintf("%-15s %s", dim.Render(f), v))
		}
	}
	lines = append(lines, "", dim.Render("enter  next field · esc  cancel"))
	return lipgloss.NewStyle().
		Border(lipgloss.RoundedBorder()).
		BorderForeground(colEmber).
		Padding(1, 2).
		Render(strings.Join(lines, "\n"))
}

func (m model) header() string {
	left := brand.Render("ptype") + dim.Render(" console")
	state := badStyle.Render("● offline")
	if m.online {
		state = okStyle.Render("● online")
	}
	right := dim.Render(m.cfg.API) + "  " + state
	gap := m.width - lipgloss.Width(left) - lipgloss.Width(right)
	if gap < 1 {
		gap = 1
	}
	return left + strings.Repeat(" ", gap) + right
}

func (m model) footer() string {
	help := "tab sections · 1-8 jump · ↑↓ move · space toggle · a add · d delete · r refresh · ctrl-r clear · q quit"
	switch m.active {
	case tabRequests:
		help = "tab sections · ↑↓ move · enter run agent · R run all · a new request · ctrl-r clear · q quit"
	case tabOverview:
		help = "tab sections · ↑↓ move · enter expand/jump · a new project · ctrl-r clear · q quit"
	case tabTimeline:
		help = "← → step through every change · r refresh · q quit"
	case tabTalk:
		help = "tab sections · [ ] switch project · enter ask · r re-summarize · q quit"
	case tabProviders:
		help = "tab sections · ↑↓ move · enter set active · m pick model · a add · d delete · q quit"
	}
	if m.formOpen {
		help = "type a value · enter next field · esc cancel"
	}
	status := dim.Render(m.status)
	if m.isErr {
		status = badStyle.Render(m.status)
	}
	left := " " + helpStyle.Render(clip(help, m.width-lipgloss.Width(status)-3))
	gap := m.width - lipgloss.Width(left) - lipgloss.Width(status) - 1
	if gap < 1 {
		gap = 1
	}
	return left + strings.Repeat(" ", gap) + status + " "
}

func (m model) sidebarLines(h int) []string {
	counts := make([]int, int(tabCount))
	counts[tabOverview] = len(m.pending())
	counts[tabTimeline] = len(m.events())
	if m.snap != nil {
		counts[tabTalk] = len(m.snap.Projects)
	}
	counts[tabRequests] = len(m.pending())
	counts[tabMCPs] = len(m.cfg.MCPs)
	counts[tabProviders] = len(m.cfg.Providers)
	counts[tabFilesystems] = len(m.cfg.Filesystems)
	counts[tabAgents] = len(m.cfg.Agents)

	var lines []string
	lines = append(lines, brand.Render("ptype")+"  "+dim.Render("console"))
	lines = append(lines, "")
	for i, name := range tabNames {
		num := fmt.Sprintf("%d", counts[i])
		pad := sidebarW - 2 - lipgloss.Width(name) - lipgloss.Width(num) - 2
		if pad < 0 {
			pad = 0
		}
		line := " " + name + strings.Repeat(" ", pad) + num + " "
		if tab(i) == m.active {
			lines = append(lines, navActive.Render(padRight(line, sidebarW-2)))
		} else {
			lines = append(lines, navIdle.Render(padRight(line, sidebarW-2)))
		}
	}
	for len(lines) < h-2 {
		lines = append(lines, "")
	}
	st := okStyle.Render("● online")
	if !m.online {
		st = badStyle.Render("● offline")
	}
	if p, ok := m.activeProvider(); ok {
		lines = append(lines, dim.Render("provider "+clip(p.Model, 12)))
	}
	lines = append(lines, dim.Render("device"), " "+st, dim.Render("key "+m.cfg.DeviceKey))
	return m.fit(lines, h)
}

func (m model) contentLines(w int, h int) []string {
	switch m.active {
	case tabOverview:
		return m.overviewLines(w, h)
	case tabTimeline:
		return m.timelineLines(w, h)
	case tabTalk:
		return m.talkLines(w, h)
	case tabRequests:
		return m.requestsLines(w, h)
	}
	rows := m.rows()
	widths := m.colWidths(w)
	var lines []string
	lines = append(lines, m.headerRow(widths))
	lines = append(lines, dim.Render(strings.Repeat("─", minInt(w, sum(widths)+len(widths)+2))))

	vis := h - 2
	start := 0
	if m.cursor >= vis {
		start = m.cursor - vis + 1
	}
	for i := start; i < len(rows) && i < start+vis; i++ {
		lines = append(lines, m.tableRow(rows[i], widths, i == m.cursor))
	}
	if len(rows) == 0 {
		lines = append(lines, "", dim.Render("  (nothing here — press a to add)"))
	}
	return m.fit(lines, h)
}

// requestsLines renders pending and completed tasks as two labelled sections.
func (m model) requestsLines(w int, h int) []string {
	widths := m.colWidths(w)
	rows := m.rows()
	pending, completed := 0, 0
	for _, r := range rows {
		if r.done {
			completed++
		} else {
			pending++
		}
	}

	type el struct {
		text   string
		rowIdx int
	}
	var body []el
	body = append(body, el{text: sectionHeader("pending", pending), rowIdx: -1})
	for i, r := range rows {
		if !r.done {
			body = append(body, el{text: m.tableRow(r, widths, i == m.cursor), rowIdx: i})
		}
	}
	body = append(body, el{text: sectionHeader("completed", completed), rowIdx: -1})
	for i, r := range rows {
		if r.done {
			body = append(body, el{text: m.tableRow(r, widths, i == m.cursor), rowIdx: i})
		}
	}

	curIdx := 0
	for j, e := range body {
		if e.rowIdx == m.cursor {
			curIdx = j
			break
		}
	}
	vis := h - 2
	start := 0
	if curIdx >= vis {
		start = curIdx - vis + 1
	}

	var lines []string
	lines = append(lines, m.headerRow(widths))
	lines = append(lines, dim.Render(strings.Repeat("─", minInt(w, sum(widths)+len(widths)+2))))
	for j := start; j < len(body) && j < start+vis; j++ {
		lines = append(lines, body[j].text)
	}
	return m.fit(lines, h)
}

func sectionHeader(title string, n int) string {
	return sectionStyle.Render(title) + dim.Render(fmt.Sprintf("  %d", n))
}

func (m model) headers() []string {
	switch m.active {
	case tabRequests:
		return []string{"id", "task", "proj", "project", "state", "est"}
	case tabMCPs:
		return []string{"", "name", "command"}
	case tabProviders:
		return []string{"", "name", "kind", "endpoint", "model"}
	case tabFilesystems:
		return []string{"", "name", "path"}
	default:
		return []string{"", "name", "command"}
	}
}

func (m model) colWidths(w int) []int {
	switch m.active {
	case tabRequests:
		return []int{6, w - 54, 12, 16, 8, 4}
	case tabProviders:
		return []int{2, 12, 8, w - 56, 18}
	default:
		return []int{2, 14, w - 22}
	}
}

func (m model) headerRow(widths []int) string {
	headers := m.headers()
	var b strings.Builder
	for i, h := range headers {
		b.WriteString(padRight(clip(h, widths[i]), widths[i]) + " ")
	}
	return dim.Render(padRight(strings.TrimRight(b.String(), " "), sum(widths)+len(widths)))
}

func (m model) tableRow(r row, widths []int, sel bool) string {
	mark := "  "
	if sel {
		mark = "› "
	}
	serviceTab := m.active != tabRequests
	var b strings.Builder
	b.WriteString(mark)
	offset := 0
	if serviceTab {
		b.WriteString(padRight(badge(r.enabled), widths[0]) + " ")
		offset = 1
	}
	for j, cell := range r.cells {
		idx := j + offset
		if idx >= len(widths) {
			break
		}
		b.WriteString(padRight(clip(cell, widths[idx]), widths[idx]) + " ")
	}
	line := strings.TrimRight(b.String(), " ")
	if r.note != "" && m.active != tabRequests {
		ns := dim
		if !r.noteOK {
			ns = badStyle
		}
		line += "  " + ns.Render(r.note)
	}
	line = padRight(line, sum(widths)+len(widths)+2)
	if sel {
		return selectedRow.Render(line)
	}
	return line
}

func (m model) overviewLines(w int, h int) []string {
	var lines []string
	lines = append(lines, pipLines(m.blink, 2)...)
	lines = append(lines, "")
	lines = append(lines, sectionStyle.Render("device"))
	if p, ok := m.activeProvider(); ok {
		lines = append(lines, "  "+dim.Render("provider  ")+p.Name+" · "+p.Model)
	}
	if m.workspace != "" {
		lines = append(lines, "  "+dim.Render("workspace ")+clip(m.workspace, w-14))
	}
	lines = append(lines, "  "+dim.Render("mcp       ")+clip(m.cfg.API+"/mcp", w-14))
	lines = append(lines, "  "+dim.Render("version   ")+version)
	lines = append(lines, "")
	lines = append(lines, sectionStyle.Render("projects"))
	if m.snap == nil {
		lines = append(lines, dim.Render("  waiting for the device…"))
	} else {
		for _, p := range m.snap.Projects {
			done, overdue, total := 0, 0, len(p.Todos)
			for _, t := range p.Todos {
				if t.State == "done" {
					done++
				}
				if t.State == "overdue" {
					overdue++
				}
			}
			frac := 0.0
			if total > 0 {
				frac = float64(done) / float64(total)
			}
			barW := w - 30
			if barW < 8 {
				barW = 8
			}
			lines = append(lines, "  "+clip(p.Title, w-4))
			git := ""
			if p.Git != "" {
				git = "  git " + p.Git
			}
			lines = append(lines, "  "+m.bar(frac, barW)+" "+dim.Render(fmt.Sprintf("%d/%d  %d overdue", done, total, overdue))+dim.Render(git))
			lines = append(lines, "")
		}
	}
	lines = append(lines, sectionStyle.Render("connections")+dim.Render("  (enter to expand · jump to item)"))
	tree := m.overviewTree()
	for i, node := range tree {
		sel := i == m.cursor
		mark := "  "
		if sel {
			mark = "› "
		}
		if node.group {
			arrow := "▸"
			if m.expanded[node.key] {
				arrow = "▾"
			}
			line := fmt.Sprintf("%s%s %s %s", mark, arrow, node.label, dim.Render(node.detail))
			if sel {
				line = selectedRow.Render(line)
			}
			lines = append(lines, line)
		} else {
			line := fmt.Sprintf("%s   %s %s %s", mark, badge(node.enabled), clip(node.label, 16), dim.Render(clip(node.detail, w-30)))
			if sel {
				line = selectedRow.Render(line)
			}
			lines = append(lines, line)
		}
	}
	return m.fit(lines, h)
}

// talkTabBar renders the row of per-project conversation tabs.
func (m model) talkTabBar(w int) string {
	parts := make([]string, 0, len(m.talkTabIDs()))
	for _, id := range m.talkTabIDs() {
		label := m.talkLabel(id)
		if id != "" {
			label = clip(label, 16)
		}
		if id == m.talkID {
			parts = append(parts, navActive.Render(label))
		} else {
			parts = append(parts, navIdle.Render(label))
		}
	}
	bar := " " + sectionStyle.Render("talk") + "  " + strings.Join(parts, dim.Render(" · "))
	return clipANSI(bar, w)
}

// talkSubtitle shows what the current tab is about.
func (m model) talkSubtitle(w int) string {
	if m.talkID == "" {
		return "  " + dim.Render("across all projects · ask · /new <title> · /plan <goal>")
	}
	if p := m.projectByID(m.talkID); p != nil {
		sub := p.Title
		if p.Description != "" {
			sub = p.Description
		}
		return "  " + dim.Render(clip(sub, w-2))
	}
	return ""
}

// talkLines renders the conversation with an inline ask box pinned to the bottom.
func (m model) talkLines(w int, h int) []string {
	header := []string{m.talkTabBar(w), m.talkSubtitle(w)}
	var convo []string
	if len(m.turns) == 0 {
		ind := (w - pipWidth) / 2
		if ind < 1 {
			ind = 1
		}
		convo = append(convo, "")
		convo = append(convo, pipLines(m.blink, ind)...)
		convo = append(convo, "")
		if m.talkBusy {
			convo = append(convo, dim.Render("  summarizing your projects…"))
		} else {
			convo = append(convo, dim.Render("  press r to summarize, or ask below"))
		}
	}
	for _, t := range m.turns {
		if t.role == "cue" {
			convo = append(convo, " "+cueStyle.Render("→ "+t.text))
			continue
		}
		label := okStyle.Render("pip")
		if t.role == "you" {
			label = navIdle.Render("you")
		}
		body := t.text
		if t.text == "" && m.talkBusy && t == m.turns[len(m.turns)-1] {
			body = "…"
		}
		for i, ln := range wrapText(body, w-6) {
			if i == 0 {
				convo = append(convo, " "+label+" "+ln)
			} else {
				convo = append(convo, "     "+ln)
			}
		}
		convo = append(convo, "")
	}

	budget := h - 5
	if budget < 1 {
		budget = 1
	}
	if len(convo) > budget {
		convo = convo[len(convo)-budget:]
	}

	lines := append([]string{}, header...)
	lines = append(lines, convo...)
	for len(lines) < h-3 {
		lines = append(lines, "")
	}
	lines = append(lines, m.contextLine(w))
	lines = append(lines, dim.Render(strings.Repeat("─", w)))
	lines = append(lines, " "+navActive.Render("ask")+" "+m.talkInput.View())
	return lines
}

// contextUsed estimates the tokens the model is seeing (system + conversation).
func (m model) contextUsed() int {
	chars := len(talkSystem) + len(m.stateContext()) + 80
	for _, t := range m.turns {
		chars += len(t.text)
	}
	return chars / 4
}

func humanTok(n int) string {
	if n >= 1000 {
		return fmt.Sprintf("%.1fk", float64(n)/1000)
	}
	return strconv.Itoa(n)
}

func (m model) contextLine(w int) string {
	used := m.contextUsed()
	lim := m.contextLimit
	if lim <= 0 {
		lim = 8192
	}
	pct := used * 100 / lim
	if pct > 100 {
		pct = 100
	}
	barw := 16
	filled := barw * used / lim
	if filled > barw {
		filled = barw
	}
	bar := barFull.Render(strings.Repeat("█", filled)) + barEmpty.Render(strings.Repeat("░", barw-filled))
	return " " + dim.Render("context ") + bar + dim.Render(fmt.Sprintf("  %s / %s · %d%% used", humanTok(used), humanTok(lim), pct))
}

func (m model) bar(frac float64, width int) string {
	full := int(frac*float64(width) + 0.5)
	if full > width {
		full = width
	}
	return barFull.Render(strings.Repeat("█", full)) + barEmpty.Render(strings.Repeat("░", width-full))
}

func (m model) inspectorLines(w int) []string {
	switch m.active {
	case tabOverview:
		return []string{
			sectionStyle.Render("about"),
			"  " + dim.Render("ptype console manages a ptype device"),
			"  " + dim.Render("from your computer."),
			"",
			sectionStyle.Render("keys"),
			"  " + dim.Render("1-8 / tab   switch section"),
			"  " + dim.Render("↑ ↓         move selection"),
			"  " + dim.Render("← →         step the timeline"),
			"  " + dim.Render("enter       expand group / jump"),
			"  " + dim.Render("space       enable / disable"),
			"  " + dim.Render("a           add project (overview) / request (requests)"),
			"  " + dim.Render("d           delete"),
			"  " + dim.Render("r           refresh from box"),
			"  " + dim.Render("ctrl-r      clear all projects & tasks"),
		}
	case tabTimeline:
		return []string{
			sectionStyle.Render("legend"),
			"  " + okStyle.Render("◆") + dim.Render("  seed captured (device)"),
			"  " + dim.Render("▸  project created"),
			"  " + dim.Render("▶  agent run started"),
			"  " + okStyle.Render("✓") + dim.Render("  tester passed"),
			"  " + badStyle.Render("!") + dim.Render("  tester flagged"),
			"  " + dim.Render("⏺  git commit"),
			"  " + dim.Render("＋  request created (talk)"),
			"  " + dim.Render("◈  provider switched"),
			"  " + dim.Render("⚙  system"),
			"",
			sectionStyle.Render("actions"),
			"  " + dim.Render("▤ read  {} write  $ shell"),
			"  " + dim.Render("✓ test  ? search  @ net"),
			"  " + dim.Render("♪ voice  ✦ think"),
			"",
			sectionStyle.Render("navigate"),
			"  " + dim.Render("← → step through every change"),
			"  " + dim.Render("the log lives locally on the box"),
		}
	case tabTalk:
		projects, pending := 0, 0
		if m.snap != nil {
			projects = len(m.snap.Projects)
			pending = len(m.snap.PendingRequests())
		}
		return []string{
			sectionStyle.Render("summary"),
			kv("model", m.cfg.Providers[0].Model, w),
			kv("projects", fmt.Sprintf("%d", projects), w),
			kv("talking about", m.talkLabel(m.talkID), w),
			kv("open tasks", fmt.Sprintf("%d", pending), w),
			"",
			dim.Render("  the model reads your live ledger and"),
			"  " + dim.Render("writes what's happening across it."),
			"",
			dim.Render("  [ ]  switch project"),
			dim.Render("  r    re-summarize this tab"),
		}	}
	rows := m.rows()
	if m.cursor >= len(rows) {
		return []string{dim.Render("no selection")}
	}
	r := rows[m.cursor]
	var lines []string
	switch m.active {
	case tabRequests:
		lines = append(lines,
			sectionStyle.Render("task"),
			kv("id", r.id, w),
			kv("title", r.cells[1], w),
			kv("project id", r.cells[2], w),
			kv("project", r.cells[3], w),
			kv("state", r.cells[4], w),
			kv("estimate", r.cells[5], w),
		)
		if p := m.projectByID(r.cells[2]); p != nil && p.Git != "" {
			lines = append(lines, kv("git", p.Git, w))
		}
		if th := m.threadFor(r.id); th != nil {
			lines = append(lines, "", sectionStyle.Render("thread"))
			for _, msg := range th.Messages {
				role := okStyle.Render("pip")
				if msg.Role == "user" {
					role = navIdle.Render("you")
				}
				for i, ln := range wrapText(msg.Text, w-6) {
					if i == 0 {
						lines = append(lines, " "+role+" "+ln)
					} else {
						lines = append(lines, "     "+ln)
					}
				}
			}
			if len(th.Actions) > 0 {
				lines = append(lines, "", sectionStyle.Render(fmt.Sprintf("actions (%d)", len(th.Actions))))
				for _, a := range th.Actions {
					lines = append(lines, fmt.Sprintf(" %s %s", actionGlyph(a.Kind), clip(a.Label, w-8)))
				}
			}
		} else {
			lines = append(lines, "", dim.Render(" no thread yet"))
		}
		lines = append(lines, "", dim.Render(" enter to run the agent on this task"))
	case tabMCPs:
		for _, x := range m.cfg.MCPs {
			if x.Name == r.id {
				lines = append(lines, sectionStyle.Render("mcp server"), kv("name", x.Name, w), kv("command", x.Command, w), kv("status", onOff(x.Enabled), w))
			}
		}
		lines = append(lines, "", dim.Render(" space toggles · d deletes"))
	case tabProviders:
		for _, x := range m.cfg.Providers {
			if x.Name == r.id {
				kind := x.Kind
				if kind == "" {
					kind = "ollama"
				}
				key := "—"
				if x.APIKey != "" {
					key = "set (hidden)"
				}
				lines = append(lines, sectionStyle.Render("provider"), kv("name", x.Name, w), kv("kind", kind, w), kv("endpoint", x.BaseURL, w), kv("model", x.Model, w), kv("api key", key, w), kv("status", onOff(x.Enabled), w))
			}
		}
		lines = append(lines, "", dim.Render(" enter active · m pick model · space toggle · d delete"))
	case tabFilesystems:
		for _, x := range m.cfg.Filesystems {
			if x.Name == r.id {
				lines = append(lines, sectionStyle.Render("filesystem"), kv("name", x.Name, w), kv("path", x.Path, w), kv("status", onOff(x.Enabled), w))
			}
		}
	case tabAgents:
		for _, x := range m.cfg.Agents {
			if x.Name == r.id {
				found := "not installed"
				if m.detected[x.Command] {
					found = "found on PATH"
				}
				lines = append(lines, sectionStyle.Render("agent"), kv("name", x.Name, w), kv("command", x.Command, w), kv("detected", found, w), kv("status", onOff(x.Enabled), w))
			}
		}
		lines = append(lines, "", dim.Render(" agents are launched by the box when a run starts"))
	}
	return lines
}

func (m model) pane(title string, body []string, wOuter, hOuter int, accent lipgloss.Color) string {
	wInner, hInner := wOuter-2, hOuter-2
	if wInner < 4 {
		wInner = 4
	}
	if hInner < 2 {
		hInner = 2
	}
	lines := []string{bold.Render(title), dim.Render(strings.Repeat("─", wInner))}
	lines = append(lines, body...)
	lines = padLines(lines, hInner)
	for i := range lines {
		lines[i] = clipANSI(lines[i], wInner)
	}
	return lipgloss.NewStyle().
		Border(lipgloss.RoundedBorder()).
		BorderForeground(accent).
		Width(wInner).
		Height(hInner).
		Render(strings.Join(lines, "\n"))
}

// ---- helpers ----

func (m model) pending() []Todo {
	if m.snap == nil {
		return nil
	}
	return m.snap.PendingRequests()
}

func (m model) events() []Event {
	if m.snap == nil {
		return nil
	}
	return m.snap.Events
}

// timelineLines draws a graphical axis of every change with the selected one
// detailed below. Left/right keys move the playhead.
func (m model) timelineLines(w int, h int) []string {
	evs := m.events()
	var lines []string
	lines = append(lines, sectionStyle.Render("timeline")+dim.Render(fmt.Sprintf("  %d changes", len(evs))))
	lines = append(lines, dim.Render("  ← → step through everything the device and the agent did"))
	lines = append(lines, "")
	if len(evs) == 0 {
		lines = append(lines, dim.Render("  nothing has happened yet — capture a seed or run a task"))
		return m.fit(lines, h)
	}

	idx := m.tlIdx
	if idx >= len(evs) {
		idx = len(evs) - 1
	}
	if idx < 0 {
		idx = 0
	}

	slots := (w - 4) / 2
	if slots < 3 {
		slots = 3
	}
	start := idx - slots/2
	if start < 0 {
		start = 0
	}
	if start > len(evs)-slots {
		start = len(evs) - slots
	}
	if start < 0 {
		start = 0
	}
	end := start + slots
	if end > len(evs) {
		end = len(evs)
	}

	var axis strings.Builder
	for i := start; i < end; i++ {
		g := glyphFor(evs[i].Kind)
		if i == idx {
			axis.WriteString(selectedRow.Render(g))
		} else {
			axis.WriteString(dim.Render(g))
		}
		if i < end-1 {
			axis.WriteString(dim.Render("─"))
		}
	}
	lines = append(lines, "  "+axis.String())
	lines = append(lines, "  "+strings.Repeat(" ", (idx-start)*2)+selectedRow.Render("▲"))

	e := evs[idx]
	lines = append(lines, "")
	lines = append(lines, sectionStyle.Render("change")+dim.Render(fmt.Sprintf("  %d / %d", idx+1, len(evs))))
	lines = append(lines, kv("at", fmtTime(e.Ts), w))
	lines = append(lines, kv("kind", e.Kind, w))
	lines = append(lines, kv("what", e.Title, w))
	if e.Detail != "" {
		lines = append(lines, kv("detail", e.Detail, w))
	}
	if e.ProjectID != "" {
		lines = append(lines, kv("project", e.ProjectID, w))
	}

	lines = append(lines, "", sectionStyle.Render("around"))
	lo, hi := idx-3, idx+4
	if lo < 0 {
		lo = 0
	}
	if hi > len(evs) {
		hi = len(evs)
	}
	for i := lo; i < hi; i++ {
		mark := "  "
		if i == idx {
			mark = "▸ "
		}
		row := fmt.Sprintf("%s%s %s %s", mark, fmtTime(evs[i].Ts), glyphFor(evs[i].Kind), clip(evs[i].Title, w-22))
		if i == idx {
			row = selectedRow.Render(row)
		}
		lines = append(lines, row)
	}
	return m.fit(lines, h)
}

func fmtTime(ts int64) string {
	return time.UnixMilli(ts).Format("15:04:05")
}

func glyphFor(kind string) string {
	switch kind {
	case "seed":
		return "◆"
	case "project":
		return "▸"
	case "run":
		return "▶"
	case "done":
		return "✓"
	case "flag":
		return "!"
	case "commit":
		return "⏺"
	case "request":
		return "＋"
	case "mcp":
		return "⊕"
	case "provider":
		return "◈"
	case "system":
		return "⚙"
	default:
		return actionGlyph(kind)
	}
}
func (m model) fit(lines []string, h int) []string { return padLines(lines, h) }

func badge(enabled bool) string {
	if enabled {
		return okStyle.Render("●")
	}
	return faint.Render("○")
}

func padLines(lines []string, n int) []string {
	out := make([]string, n)
	for i := 0; i < n && i < len(lines); i++ {
		out[i] = lines[i]
	}
	return out
}

func clip(s string, w int) string {
	if w <= 0 {
		return ""
	}
	r := []rune(s)
	if len(r) <= w {
		return s
	}
	if w == 1 {
		return "…"
	}
	return string(r[:w-1]) + "…"
}

func clipANSI(s string, w int) string {
	if lipgloss.Width(s) <= w {
		return s
	}
	var b strings.Builder
	visible := 0
	inEsc := false
	for _, r := range s {
		if r == 0x1b {
			inEsc = true
			b.WriteRune(r)
			continue
		}
		if inEsc {
			b.WriteRune(r)
			if r == 'm' {
				inEsc = false
			}
			continue
		}
		if visible >= w-1 {
			b.WriteString("…\x1b[0m")
			return b.String()
		}
		b.WriteRune(r)
		visible++
	}
	return b.String()
}

func padRight(s string, w int) string {
	d := w - lipgloss.Width(s)
	if d <= 0 {
		return s
	}
	return s + strings.Repeat(" ", d)
}

func sum(xs []int) int {
	t := 0
	for _, x := range xs {
		t += x
	}
	return t
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func kv(k, v string, w int) string {
	return fmt.Sprintf("  %s %s", dim.Render(padRight(k, 9)), clip(v, maxInt(0, w-12)))
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func wrapText(s string, w int) []string {
	words := strings.Fields(s)
	if len(words) == 0 {
		return []string{""}
	}
	var out []string
	line := ""
	for _, word := range words {
		if line != "" && len(line)+1+len(word) > w {
			out = append(out, line)
			line = word
		} else if line == "" {
			line = word
		} else {
			line += " " + word
		}
	}
	out = append(out, line)
	return out
}

func onOff(b bool) string {
	if b {
		return "on"
	}
	return "off"
}

func estLabel(h int) string {
	if h <= 0 {
		return "-"
	}
	return fmt.Sprintf("%dh", h)
}

func actionGlyph(kind string) string {
	switch kind {
	case "read":
		return "▤"
	case "write":
		return "{}"
	case "shell":
		return "$"
	case "test":
		return "✓"
	case "search":
		return "?"
	case "net":
		return "@"
	case "voice":
		return "♪"
	default:
		return "✦"
	}
}

func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	if n <= 1 {
		return "…"
	}
	return string(r[:n-1]) + "…"
}

func main() {
	args := os.Args[1:]
	if api := flagValue(args, "--api"); api != "" {
		os.Setenv("PTYPE_API", api)
	}
	if len(args) > 0 && args[0] == "mcp" {
		runMcp(args[1:])
		return
	}
	if len(args) > 0 && args[0] == "start" {
		startServices(effectiveAPI())
	}
	p := tea.NewProgram(newModel(), tea.WithAltScreen())
	if _, err := p.Run(); err != nil {
		panic(err)
	}
}
