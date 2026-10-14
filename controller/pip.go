package main

import (
	"strconv"
	"strings"
	"time"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"
)

// blinkMsg drives Pip's occasional blink.
type blinkMsg struct{}

func blinkCmd() tea.Cmd {
	return tea.Tick(450*time.Millisecond, func(time.Time) tea.Msg { return blinkMsg{} })
}

// Pip — the little rainbow fire, in the terminal. Block art with a vertical
// rainbow gradient and two dark eye slits, blinkable, so he lives in the CLI
// the way he lives on the device.
//
// '#' = body, 'o' = eye, ' ' = empty. Wider than tall in cells so he reads
// chunky (terminal cells are ~2:1 tall).
var pipArt = []string{
	"      ###      ",
	"     #####     ",
	"    #######    ",
	"   #########   ",
	"  ###########  ",
	" ############# ",
	" ####o###o#### ",
	" ############# ",
	"  ###########  ",
	"   #########   ",
	"    #######    ",
}

const pipWidth = 15

var pipStops = []string{"#FFB59E", "#FFE2A0", "#B7F0C8", "#A6E8FF", "#C3B8FF"}

func hexRGB(h string) (int, int, int) {
	h = strings.TrimPrefix(h, "#")
	r, _ := strconv.ParseInt(h[0:2], 16, 32)
	g, _ := strconv.ParseInt(h[2:4], 16, 32)
	b, _ := strconv.ParseInt(h[4:6], 16, 32)
	return int(r), int(g), int(b)
}

func lerpHex(a, b string, t float64) string {
	ar, ag, ab := hexRGB(a)
	br, bg, bb := hexRGB(b)
	r := int(float64(ar) + (float64(br-ar))*t + 0.5)
	g := int(float64(ag) + (float64(bg-ag))*t + 0.5)
	bl := int(float64(ab) + (float64(bb-ab))*t + 0.5)
	return "#" + hex2(r) + hex2(g) + hex2(bl)
}

func hex2(v int) string {
	h := strconv.FormatInt(int64(v), 16)
	if len(h) < 2 {
		return "0" + h
	}
	return h
}

func pipColorAt(i, rows int) lipgloss.Color {
	t := 0.0
	if rows > 1 {
		t = float64(i) / float64(rows-1)
	}
	f := t * float64(len(pipStops)-1)
	k := int(f)
	if k > len(pipStops)-2 {
		k = len(pipStops) - 2
	}
	if k < 0 {
		k = 0
	}
	return lipgloss.Color(lerpHex(pipStops[k], pipStops[k+1], f-float64(k)))
}

// pipLines renders Pip with a left indent. When blink is true the eyes close.
func pipLines(blink bool, indent int) []string {
	rows := len(pipArt)
	pad := strings.Repeat(" ", indent)
	out := make([]string, 0, rows)
	for i, row := range pipArt {
		body := pipColorAt(i, rows)
		var b strings.Builder
		b.WriteString(pad)
		for j := 0; j < len(row); {
			ch := row[j]
			if ch == ' ' {
				b.WriteByte(' ')
				j++
				continue
			}
			col := body
			if ch == 'o' && !blink {
				col = colInk
			}
			k := j
			for k < len(row) && row[k] == ch {
				k++
			}
			b.WriteString(lipgloss.NewStyle().Foreground(col).Render(strings.Repeat("█", k-j)))
			j = k
		}
		out = append(out, b.String())
	}
	return out
}
