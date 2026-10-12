package main

import (
	_ "embed"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// The ptype engine is bundled into the console so `ptype start` works anywhere.
//
//go:embed engine/server.mjs
var engineSource []byte

func effectiveAPI() string {
	if v := os.Getenv("PTYPE_API"); v != "" {
		return v
	}
	return "http://localhost:8787"
}

func flagValue(args []string, name string) string {
	for i, a := range args {
		if a == name && i+1 < len(args) {
			return args[i+1]
		}
		if strings.HasPrefix(a, name+"=") {
			return strings.TrimPrefix(a, name+"=")
		}
	}
	return ""
}

func httpOK(url string) bool {
	c := &http.Client{Timeout: 1500 * time.Millisecond}
	res, err := c.Get(url)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	return res.StatusCode < 500
}

func portOf(base string) string {
	s := strings.TrimPrefix(strings.TrimPrefix(base, "http://"), "https://")
	if i := strings.IndexByte(s, '/'); i >= 0 {
		s = s[:i]
	}
	if i := strings.IndexByte(s, ':'); i >= 0 {
		return s[i+1:]
	}
	return "8787"
}

// startServices brings up Ollama and the ptype engine, then returns so the
// console can connect.
func startServices(apiBase string) {
	log := func(format string, a ...any) { fmt.Fprintf(os.Stderr, "ptype start · "+format+"\n", a...) }

	if httpOK("http://localhost:11434/api/tags") {
		log("ollama already running")
	} else if _, err := exec.LookPath("ollama"); err == nil {
		cmd := exec.Command("ollama", "serve")
		cmd.Stdout, cmd.Stderr = nil, nil
		if err := cmd.Start(); err == nil {
			log("started ollama serve (pid %d)", cmd.Process.Pid)
		} else {
			log("could not start ollama: %v", err)
		}
	} else {
		log("ollama not found — install from https://ollama.com (chat/agent will be offline)")
	}

	if httpOK(apiBase + "/api/health") {
		log("engine already running at %s", apiBase)
		return
	}

	dir, err := os.UserCacheDir()
	if err != nil {
		dir = os.TempDir()
	}
	dir = filepath.Join(dir, "ptype")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		log("could not create cache dir: %v", err)
		return
	}
	path := filepath.Join(dir, "server.mjs")
	if err := os.WriteFile(path, engineSource, 0o644); err != nil {
		log("could not write the engine: %v", err)
		return
	}
	if _, err := exec.LookPath("node"); err != nil {
		log("node not found — install Node.js 20+ to run the engine")
		return
	}

	cmd := exec.Command("node", path)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "PORT="+portOf(apiBase))
	cmd.Stdout, cmd.Stderr = nil, nil
	if err := cmd.Start(); err != nil {
		log("could not start the engine: %v", err)
		return
	}
	log("started engine (pid %d) → %s", cmd.Process.Pid, apiBase)

	deadline := time.Now().Add(20 * time.Second)
	for time.Now().Before(deadline) {
		if httpOK(apiBase + "/api/health") {
			log("engine is up")
			return
		}
		time.Sleep(300 * time.Millisecond)
	}
	log("engine didn't come up — try running: node %s", path)
}
