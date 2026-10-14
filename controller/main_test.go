package main

import (
	"strings"
	"testing"
)

func newTestModel(t *testing.T) model {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	m := newModel()
	m.active = tabMCPs
	return m
}

func TestRowsReflectConfig(t *testing.T) {
	m := newTestModel(t)
	if got, want := len(m.rows()), len(m.cfg.MCPs); got != want {
		t.Fatalf("rows = %d, want %d", got, want)
	}
}

func TestToggleFlipsEnabled(t *testing.T) {
	m := newTestModel(t)
	m.cursor = 0
	before := m.cfg.MCPs[0].Enabled
	m.toggle()
	if m.cfg.MCPs[0].Enabled == before {
		t.Fatalf("toggle did not change enabled state")
	}
}

func TestCommitAddsEntry(t *testing.T) {
	m := newTestModel(t)
	n := len(m.cfg.MCPs)
	m.fields = []string{"name", "command"}
	m.values = []string{"http", "npx -y http-mcp"}
	m.commit()
	if len(m.cfg.MCPs) != n+1 {
		t.Fatalf("commit did not add an mcp")
	}
	if m.cfg.MCPs[n].Name != "http" || !m.cfg.MCPs[n].Enabled {
		t.Fatalf("added entry wrong: %+v", m.cfg.MCPs[n])
	}
}

func TestRemoveDropsEntry(t *testing.T) {
	m := newTestModel(t)
	n := len(m.cfg.MCPs)
	m.cursor = n - 1
	m.remove()
	if len(m.cfg.MCPs) != n-1 {
		t.Fatalf("remove did not drop an entry")
	}
}

func TestPendingRequestsSkipsDone(t *testing.T) {
	snap := &Snapshot{Projects: []Project{
		{ID: "p", Title: "P", Todos: []Todo{
			{ID: "a", State: "timely"},
			{ID: "b", State: "done"},
			{ID: "c", State: "overdue"},
		}},
	}}
	if got := len(snap.PendingRequests()); got != 2 {
		t.Fatalf("pending = %d, want 2", got)
	}
}

func TestTruncate(t *testing.T) {
	if got := truncate("hello", 10); got != "hello" {
		t.Fatalf("truncate short = %q", got)
	}
	if got := truncate("hello world", 5); got != "hell…" {
		t.Fatalf("truncate long = %q", got)
	}
}

func TestOverviewTreeExpands(t *testing.T) {
	m := newTestModel(t)
	m.active = tabOverview
	collapsed := len(m.overviewTree())
	m.expanded["mcps"] = true
	if got, want := len(m.overviewTree()), collapsed+len(m.cfg.MCPs); got != want {
		t.Fatalf("expanded tree = %d, want %d", got, want)
	}
}

func TestBadgeDistinguishesState(t *testing.T) {
	if badge(true) == badge(false) {
		t.Fatalf("enabled and disabled badges should differ")
	}
}

func TestRequestsSplitPendingAndDone(t *testing.T) {
	m := newTestModel(t)
	m.active = tabRequests
	m.snap = &Snapshot{Projects: []Project{{ID: "p", Title: "P", Todos: []Todo{
		{ID: "a", State: "timely"},
		{ID: "b", State: "done"},
	}}}}
	rows := m.rows()
	if len(rows) != 2 || rows[0].done || !rows[1].done {
		t.Fatalf("rows should be pending-then-done: %+v", rows)
	}
	if rows[0].cells[2] != "p" {
		t.Fatalf("project id column missing: %+v", rows[0].cells)
	}
}

func TestTimelineRenders(t *testing.T) {
	m := newTestModel(t)
	m.active = tabTimeline
	m.snap = &Snapshot{Events: []Event{
		{Ts: 1700000000000, Kind: "seed", Title: "a captured thought"},
		{Ts: 1700000001000, Kind: "commit", Title: "committed abc1234"},
	}}
	m.tlIdx = 1
	out := strings.Join(m.timelineLines(60, 24), "\n")
	if !strings.Contains(out, "timeline") || !strings.Contains(out, "commit") {
		t.Fatalf("timeline render missing content:\n%s", out)
	}
}

func TestParseInstrument(t *testing.T) {
	s := "Sure, I'll add that.\n[instrument]{\"requests\":[{\"project_id\":\"proj-album\",\"title\":\"Add a bridge\"}]}[/instrument]"
	clean, inst, ok := parseInstrument(s)
	if !ok {
		t.Fatalf("expected instrumentation to parse")
	}
	if len(inst.Requests) != 1 || inst.Requests[0].Title != "Add a bridge" || inst.Requests[0].ProjectID != "proj-album" {
		t.Fatalf("requests wrong: %+v", inst.Requests)
	}
	if strings.Contains(clean, "instrument") {
		t.Fatalf("machine block leaked into clean text: %q", clean)
	}
	if _, _, ok := parseInstrument("just a normal answer"); ok {
		t.Fatalf("should not parse when there is no block")
	}
	// llama3.1 sometimes drops the closing tag.
	s2 := "Sure.\n[instrument]{\"requests\":[{\"project_id\":\"proj-album\",\"title\":\"Add bridge\"}]}"
	clean2, inst2, ok2 := parseInstrument(s2)
	if !ok2 || len(inst2.Requests) != 1 || inst2.Requests[0].Title != "Add bridge" {
		t.Fatalf("missing closing tag not parsed: %+v ok=%v", inst2, ok2)
	}
	if strings.Contains(clean2, "project_id") {
		t.Fatalf("json leaked into clean text: %q", clean2)
	}
	// Fenced json variant.
	s3 := "ok\n```json\n{\"requests\":[{\"project_id\":\"p\",\"title\":\"T\"}]}\n```"
	_, inst3, ok3 := parseInstrument(s3)
	if !ok3 || len(inst3.Requests) != 1 || inst3.Requests[0].Title != "T" {
		t.Fatalf("fenced json not parsed: %+v ok=%v", inst3, ok3)
	}
}

func TestParseNewRequest(t *testing.T) {
	cases := map[string]string{
		"add a request to remaster the album":    "remaster the album",
		"please create a task to fix the header": "fix the header",
		"new task: master the stems":             "master the stems",
	}
	for q, want := range cases {
		if got, ok := parseNewRequest(q); !ok || got != want {
			t.Fatalf("parseNewRequest(%q) = %q, %v; want %q", q, got, ok, want)
		}
	}
	if _, ok := parseNewRequest("which project is most at risk?"); ok {
		t.Fatalf("should not match a plain question")
	}
}

func TestWantsInstrument(t *testing.T) {
	yes := []string{"add a request to fix the header", "create a task for the bridge", "please break down the launch into tasks", "new task: master the album"}
	no := []string{"which project is most at risk?", "how is the album going?", "what should I focus on?", "summarize my work"}
	for _, q := range yes {
		if !wantsInstrument(q) {
			t.Fatalf("expected instrument for %q", q)
		}
	}
	for _, q := range no {
		if wantsInstrument(q) {
			t.Fatalf("did not expect instrument for %q", q)
		}
	}
}
