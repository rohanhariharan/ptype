package main

import (
	"encoding/json"
	"os"
	"path/filepath"
)

type MCP struct {
	Name    string `json:"name"`
	Command string `json:"command"`
	Enabled bool   `json:"enabled"`
}

type Provider struct {
	Name    string `json:"name"`
	Kind    string `json:"kind"` // "ollama" | "openai"
	BaseURL string `json:"baseUrl"`
	Model   string `json:"model"`
	APIKey  string `json:"apiKey"`
	Enabled bool   `json:"enabled"`
}

type Filesystem struct {
	Name    string `json:"name"`
	Path    string `json:"path"`
	Enabled bool   `json:"enabled"`
}

type Agent struct {
	Name    string `json:"name"`
	Command string `json:"command"`
	Enabled bool   `json:"enabled"`
}

type Config struct {
	API         string       `json:"api"`
	DeviceKey   string       `json:"deviceKey"`
	MCPs        []MCP        `json:"mcps"`
	Providers   []Provider   `json:"providers"`
	Filesystems []Filesystem `json:"filesystems"`
	Agents      []Agent      `json:"agents"`
}

func configPath() string {
	dir := os.Getenv("XDG_CONFIG_HOME")
	if dir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "ptype.json"
		}
		dir = filepath.Join(home, ".config")
	}
	return filepath.Join(dir, "ptype", "config.json")
}

func defaultConfig() *Config {
	return &Config{
		API:       envOr("PTYPE_API", "http://localhost:8787"),
		DeviceKey: envOr("PTYPE_KEY", "dev-demo"),
		MCPs: []MCP{
			{Name: "filesystem", Command: "npx -y @modelcontextprotocol/server-filesystem ~/dev", Enabled: true},
			{Name: "git", Command: "uvx mcp-server-git", Enabled: false},
		},
		Providers: []Provider{
			{Name: "ollama", Kind: "ollama", BaseURL: "http://localhost:11434", Model: "llama3.1:latest", Enabled: true},
			{Name: "ollama-fast", Kind: "ollama", BaseURL: "http://localhost:11434", Model: "gemma3:1b", Enabled: false},
			{Name: "lm-studio", Kind: "openai", BaseURL: "http://localhost:1234", Model: "local-model", Enabled: false},
			{Name: "anthropic", Kind: "anthropic", BaseURL: "https://api.anthropic.com", Model: "claude-3-5-sonnet-latest", Enabled: false},
		},
		Filesystems: []Filesystem{
			{Name: "projects", Path: "~/dev", Enabled: true},
		},
		Agents: []Agent{
			{Name: "opencode", Command: "opencode", Enabled: true},
			{Name: "claude", Command: "claude", Enabled: true},
			{Name: "codex", Command: "codex", Enabled: false},
		},
	}
}

func loadConfig() *Config {
	cfg := defaultConfig()
	data, err := os.ReadFile(configPath())
	if err != nil {
		return cfg
	}
	_ = json.Unmarshal(data, cfg)
	if cfg.DeviceKey == "" {
		cfg.DeviceKey = "dev-demo"
	}
	return cfg
}

func (c *Config) save() error {
	path := configPath()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
