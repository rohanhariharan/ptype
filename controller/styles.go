package main

import "github.com/charmbracelet/lipgloss"

var (
	colInk   = lipgloss.Color("#131316")
	colMint  = lipgloss.Color("#8FE0B0")
	colSky   = lipgloss.Color("#A6E8FF")
	colEmber = lipgloss.Color("#FF5B2E")
	colPeach = lipgloss.Color("#FFB59E")
	colMuted = lipgloss.Color("#6f6f78")
	colFaint = lipgloss.Color("#3a3a42")

	brand        = lipgloss.NewStyle().Bold(true).Foreground(colEmber)
	dim          = lipgloss.NewStyle().Foreground(colMuted)
	faint        = lipgloss.NewStyle().Foreground(colFaint)
	okStyle      = lipgloss.NewStyle().Foreground(colMint)
	badStyle     = lipgloss.NewStyle().Foreground(colEmber)
	sectionStyle = lipgloss.NewStyle().Bold(true).Foreground(colSky)
	bold         = lipgloss.NewStyle().Bold(true)
	selectedRow  = lipgloss.NewStyle().Bold(true).Foreground(colMint)

	navActive = lipgloss.NewStyle().Bold(true).Foreground(colInk).Background(colMint)
	navIdle   = lipgloss.NewStyle().Foreground(colMuted)
	cueStyle  = lipgloss.NewStyle().Bold(true).Foreground(colPeach)
	barFull   = lipgloss.NewStyle().Foreground(colMint)
	barEmpty  = lipgloss.NewStyle().Foreground(colFaint)

	helpStyle = lipgloss.NewStyle().Foreground(colMuted)
)
