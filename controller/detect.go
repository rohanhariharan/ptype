package main

import "os/exec"

// Detected reports which of the given agent commands exist on PATH.
func Detected(commands []string) map[string]bool {
	found := make(map[string]bool, len(commands))
	for _, c := range commands {
		_, err := exec.LookPath(c)
		found[c] = err == nil
	}
	return found
}
