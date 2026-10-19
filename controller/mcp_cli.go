package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// External MCP servers Pip can call. The engine reads the same file
// (~/.config/ptype/mcp.json); the CLI just edits it and asks the engine to
// reconnect.

type mcpServer struct {
	Name    string            `json:"name"`
	Enabled *bool             `json:"enabled,omitempty"`
	Command string            `json:"command,omitempty"`
	Args    []string          `json:"args,omitempty"`
	Env     map[string]string `json:"env,omitempty"`
	URL     string            `json:"url,omitempty"`
	Headers map[string]string `json:"headers,omitempty"`
}

type mcpFile struct {
	Servers []mcpServer `json:"servers"`
}

func mcpConfigPath() string {
	if p := os.Getenv("PTYPE_MCP_CONFIG"); p != "" {
		return p
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".config", "ptype", "mcp.json")
}

func readMcpFile() mcpFile {
	b, err := os.ReadFile(mcpConfigPath())
	if err != nil {
		return mcpFile{}
	}
	var f mcpFile
	_ = json.Unmarshal(b, &f)
	return f
}

func writeMcpFile(f mcpFile) error {
	p := mcpConfigPath()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	b, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(p, append(b, '\n'), 0o644)
}

// Ask a running engine to reconnect; silently ignore if it isn't up.
func mcpReload() bool {
	client := &http.Client{Timeout: 1500 * time.Millisecond}
	resp, err := client.Post(strings.TrimSuffix(effectiveAPI(), "/")+"/api/mcps/reload", "application/json", nil)
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode < 300
}

func mcpFlags(args []string) []string {
	out := []string{}
	for i := 0; i < len(args); i++ {
		a := args[i]
		if a == "--command" || a == "--url" || a == "--header" || a == "--env" || a == "--api" || a == "--key" {
			i++
			continue
		}
		if strings.HasPrefix(a, "--") {
			continue
		}
		out = append(out, a)
	}
	return out
}

func mcpValues(args []string, name string) []string {
	out := []string{}
	for i := 0; i < len(args); i++ {
		a := args[i]
		if a == name && i+1 < len(args) {
			out = append(out, args[i+1])
			i++
			continue
		}
		if strings.HasPrefix(a, name+"=") {
			out = append(out, strings.TrimPrefix(a, name+"="))
		}
	}
	return out
}

func mcpUsage() {
	fmt.Fprintln(os.Stderr, `usage:
  ptype mcp list
  ptype mcp add <name> --command "npx -y @modelcontextprotocol/server-filesystem /tmp"
  ptype mcp add <name> --url https://example.com/mcp [--header "Authorization: Bearer $TOKEN"]
  ptype mcp remove <name>
  ptype mcp enable|disable <name>
  ptype mcp reload`)
}

func runMcp(args []string) {
	if len(args) == 0 {
		mcpUsage()
		return
	}
	switch args[0] {
	case "list", "ls":
		f := readMcpFile()
		if len(f.Servers) == 0 {
			fmt.Println("no servers")
			return
		}
		for _, s := range f.Servers {
			state := "on"
			if s.Enabled != nil && !*s.Enabled {
				state = "off"
			}
			kind, target := "stdio", s.Command
			if s.URL != "" {
				kind, target = "http", s.URL
			}
			if len(s.Args) > 0 {
				target += " " + strings.Join(s.Args, " ")
			}
			fmt.Printf("%-20s %-5s %-3s %s\n", s.Name, kind, state, target)
		}

	case "add":
		pos := mcpFlags(args[1:])
		if len(pos) == 0 {
			fmt.Fprintln(os.Stderr, "ptype mcp add: name required")
			return
		}
		name := pos[0]
		command := flagValue(args, "--command")
		url := flagValue(args, "--url")
		if command == "" && url == "" {
			fmt.Fprintln(os.Stderr, "ptype mcp add: --command or --url required")
			return
		}
		s := mcpServer{Name: name, URL: url}
		if command != "" {
			parts := strings.Fields(command)
			s.Command = parts[0]
			s.Args = parts[1:]
		}
		for _, h := range mcpValues(args, "--header") {
			k, v, ok := strings.Cut(h, ":")
			if !ok {
				k, v, ok = strings.Cut(h, "=")
			}
			if ok {
				if s.Headers == nil {
					s.Headers = map[string]string{}
				}
				s.Headers[strings.TrimSpace(k)] = strings.TrimSpace(v)
			}
		}
		for _, e := range mcpValues(args, "--env") {
			k, v, ok := strings.Cut(e, "=")
			if ok {
				if s.Env == nil {
					s.Env = map[string]string{}
				}
				s.Env[k] = v
			}
		}
		for _, a := range args {
			if a == "--disabled" {
				off := false
				s.Enabled = &off
			}
		}
		f := readMcpFile()
		replaced := false
		for i := range f.Servers {
			if f.Servers[i].Name == name {
				f.Servers[i] = s
				replaced = true
			}
		}
		if !replaced {
			f.Servers = append(f.Servers, s)
		}
		if err := writeMcpFile(f); err != nil {
			fmt.Fprintf(os.Stderr, "ptype mcp: %v\n", err)
			return
		}
		if mcpReload() {
			fmt.Printf("added %s (engine reloaded)\n", name)
		} else {
			fmt.Printf("added %s (engine not running — restart to load)\n", name)
		}

	case "remove", "rm":
		pos := mcpFlags(args[1:])
		if len(pos) == 0 {
			fmt.Fprintln(os.Stderr, "ptype mcp remove: name required")
			return
		}
		name := pos[0]
		f := readMcpFile()
		out := make([]mcpServer, 0, len(f.Servers))
		found := false
		for _, s := range f.Servers {
			if s.Name == name {
				found = true
				continue
			}
			out = append(out, s)
		}
		if !found {
			fmt.Fprintf(os.Stderr, "no server %q\n", name)
			return
		}
		f.Servers = out
		if err := writeMcpFile(f); err != nil {
			fmt.Fprintf(os.Stderr, "ptype mcp: %v\n", err)
			return
		}
		if mcpReload() {
			fmt.Printf("removed %s (engine reloaded)\n", name)
		} else {
			fmt.Printf("removed %s\n", name)
		}

	case "enable", "disable":
		pos := mcpFlags(args[1:])
		if len(pos) == 0 {
			fmt.Fprintf(os.Stderr, "ptype mcp %s: name required\n", args[0])
			return
		}
		name := pos[0]
		on := args[0] == "enable"
		f := readMcpFile()
		found := false
		for i := range f.Servers {
			if f.Servers[i].Name == name {
				f.Servers[i].Enabled = &on
				found = true
			}
		}
		if !found {
			fmt.Fprintf(os.Stderr, "no server %q\n", name)
			return
		}
		if err := writeMcpFile(f); err != nil {
			fmt.Fprintf(os.Stderr, "ptype mcp: %v\n", err)
			return
		}
		if mcpReload() {
			fmt.Printf("%s %s (engine reloaded)\n", args[0], name)
		} else {
			fmt.Printf("%s %s\n", args[0], name)
		}

	case "reload":
		if mcpReload() {
			fmt.Println("engine reloaded")
		} else {
			fmt.Fprintln(os.Stderr, "engine not reachable")
		}

	default:
		mcpUsage()
	}
}
