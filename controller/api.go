package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

type Todo struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	State    string `json:"state"`
	Estimate int    `json:"estimate"`
}

type Project struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Code        string `json:"code"`
	Git         string `json:"git"`
	Todos       []Todo `json:"todos"`
}

type Message struct {
	Role string `json:"role"`
	Text string `json:"text"`
}

type Action struct {
	Kind  string `json:"kind"`
	Label string `json:"label"`
}

type Thread struct {
	TodoID   string    `json:"todo_id"`
	Title    string    `json:"title"`
	Messages []Message `json:"messages"`
	Actions  []Action  `json:"actions"`
}

type Snapshot struct {
	Projects []Project           `json:"projects"`
	Threads  []Thread            `json:"threads"`
	Actions  map[string][]Action `json:"actions"`
	Events   []Event             `json:"events"`
}

// Event is one entry on the timeline: a change made by the device or the agent.
type Event struct {
	ID        int64  `json:"id"`
	Ts        int64  `json:"ts"`
	Kind      string `json:"kind"`
	Title     string `json:"title"`
	Detail    string `json:"detail"`
	ProjectID string `json:"project_id"`
	TodoID    string `json:"todo_id"`
}

type API struct {
	base string
	key  string
	hc   *http.Client
}

func NewAPI(base, key string) *API {
	return &API{base: base, key: key, hc: &http.Client{Timeout: 120 * time.Second}}
}

func (a *API) url(path string) string {
	return fmt.Sprintf("%s/api/device/%s%s", a.base, a.key, path)
}

func (a *API) Healthy() bool {
	res, err := a.hc.Get(a.base + "/api/health")
	if err != nil {
		return false
	}
	defer res.Body.Close()
	return res.StatusCode == 200
}

// SetProvider points the box at a provider and returns the workspace root and
// the model's context window.
func (a *API) SetProvider(kind, baseURL, model, apiKey string) (string, int, error) {
	body, _ := json.Marshal(map[string]string{"kind": kind, "baseUrl": baseURL, "model": model, "apiKey": apiKey})
	res, err := a.hc.Post(a.base+"/api/config", "application/json", bytes.NewReader(body))
	if err != nil {
		return "", 0, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return "", 0, fmt.Errorf("config: %s", res.Status)
	}
	var out struct {
		Workspace     string `json:"workspace"`
		ContextLength int    `json:"contextLength"`
	}
	_ = json.NewDecoder(res.Body).Decode(&out)
	return out.Workspace, out.ContextLength, nil
}

// Models lists the models the active provider locally has, plus recommended picks.
func (a *API) Models() (models []string, recommended []string, err error) {
	res, err := a.hc.Get(a.base + "/api/models")
	if err != nil {
		return nil, nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, nil, fmt.Errorf("models: %s", res.Status)
	}
	var out struct {
		Models      []string `json:"models"`
		Recommended []string `json:"recommended"`
	}
	_ = json.NewDecoder(res.Body).Decode(&out)
	return out.Models, out.Recommended, nil
}

func (a *API) Snapshot() (*Snapshot, error) {
	res, err := a.hc.Get(a.url("/snapshot"))
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("snapshot: %s", res.Status)
	}
	var snap Snapshot
	if err := json.NewDecoder(res.Body).Decode(&snap); err != nil {
		return nil, err
	}
	return &snap, nil
}

// Run starts the agent on a task and returns the thread's newest agent message.
func (a *API) Run(todoID string) (string, error) {
	body, _ := json.Marshal(map[string]string{"todoId": todoID})
	res, err := a.hc.Post(a.url("/run"), "application/json", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return "", fmt.Errorf("run: %s", res.Status)
	}
	var out struct {
		Thread Thread `json:"thread"`
	}
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		return "", err
	}
	if n := len(out.Thread.Messages); n > 0 {
		return out.Thread.Messages[n-1].Text, nil
	}
	return "done.", nil
}

// Seed files a text seed into a project.
func (a *API) Seed(content, projectID string) error {
	body, _ := json.Marshal(map[string]string{"kind": "text", "content": content, "project_id": projectID})
	res, err := a.hc.Post(a.url("/query"), "application/json", bytes.NewReader(body))
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 201 && res.StatusCode != 200 {
		return fmt.Errorf("seed: %s", res.Status)
	}
	return nil
}

// PendingRequests flattens unfinished work: timely/overdue tasks first.
func (s *Snapshot) PendingRequests() []Todo {
	var out []Todo
	for _, p := range s.Projects {
		for _, t := range p.Todos {
			if t.State != "done" {
				out = append(out, t)
			}
		}
	}
	return out
}

// NewRequest is a request the model wants created in the ledger.
type NewRequest struct {
	ProjectID string `json:"project_id"`
	Title     string `json:"title"`
	Estimate  int    `json:"estimate,omitempty"`
}

// CreateRequests files one or more requests (tasks) into the ledger.
func (a *API) CreateRequests(reqs []NewRequest) (int, error) {
	body, _ := json.Marshal(map[string]any{"requests": reqs})
	res, err := a.hc.Post(a.url("/requests"), "application/json", bytes.NewReader(body))
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	if res.StatusCode != 201 && res.StatusCode != 200 {
		return 0, fmt.Errorf("requests: %s", res.Status)
	}
	var out struct {
		Created []Todo `json:"created"`
	}
	_ = json.NewDecoder(res.Body).Decode(&out)
	return len(out.Created), nil
}

// ConsultMCP records that an MCP was consulted for context.
func (a *API) ConsultMCP(name string) error {
	body, _ := json.Marshal(map[string]string{"name": name})
	res, err := a.hc.Post(a.url("/mcp"), "application/json", bytes.NewReader(body))
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("mcp: %s", res.Status)
	}
	return nil
}

// CreateProject creates a project from a description; the box generates the
// title and a short reference code. It returns the created project.
func (a *API) CreateProject(description string, dueHours, bufferHours int) (Project, error) {
	body, _ := json.Marshal(map[string]any{"description": description, "dueHours": dueHours, "bufferHours": bufferHours})
	res, err := a.hc.Post(a.url("/projects"), "application/json", bytes.NewReader(body))
	if err != nil {
		return Project{}, err
	}
	defer res.Body.Close()
	if res.StatusCode != 201 && res.StatusCode != 200 {
		return Project{}, fmt.Errorf("project: %s", res.Status)
	}
	var out struct {
		Project Project `json:"project"`
	}
	_ = json.NewDecoder(res.Body).Decode(&out)
	return out.Project, nil
}

// ClearAll removes every project and task.
func (a *API) ClearAll() error {
	res, err := a.hc.Post(a.base+"/api/dev/clear", "application/json", nil)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("clear: %s", res.Status)
	}
	return nil
}

// ChatMsg is one turn of a conversation.
type ChatMsg struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

func (a *API) stream(body map[string]any, onToken func(string)) error {
	payload, _ := json.Marshal(body)
	res, err := a.hc.Post(a.base+"/api/llm/stream", "application/json", bytes.NewReader(payload))
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("llm: %s", res.Status)
	}
	sc := bufio.NewScanner(res.Body)
	sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for sc.Scan() {
		line := sc.Text()
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		data := strings.TrimPrefix(line, "data: ")
		if data == "[DONE]" {
			break
		}
		var ev struct {
			Token string `json:"token"`
			Error string `json:"error"`
		}
		if json.Unmarshal([]byte(data), &ev) != nil {
			continue
		}
		if ev.Error != "" {
			return fmt.Errorf("%s", ev.Error)
		}
		if ev.Token != "" {
			onToken(ev.Token)
		}
	}
	return sc.Err()
}

// Summarize streams a reply to a single prompt.
func (a *API) Summarize(prompt, system string, numPredict int, onToken func(string)) error {
	return a.stream(map[string]any{"prompt": prompt, "system": system, "name": "Pip", "numPredict": numPredict}, onToken)
}

// StreamChat streams a multi-turn reply so the model keeps its memory.
func (a *API) StreamChat(messages []ChatMsg, system string, numPredict int, onToken func(string)) error {
	return a.stream(map[string]any{"messages": messages, "system": system, "name": "Pip", "numPredict": numPredict}, onToken)
}
