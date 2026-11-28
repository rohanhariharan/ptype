#pragma once

/* Build the groovebox screen. Call with the display lock held. */
void ui_start(void);

/* Cycle the sound preset of the last-touched row and audition it.
 * Call with the display lock held. */
void ui_preset_next(void);

/* Move every row to its next sound at once (a kit change) and audition it.
 * Call with the display lock held. */
void ui_kit_next(void);

/* Toggle the quarter-note click track. Call with the display lock held. */
void ui_metronome_toggle(void);

/* Start/stop the pattern, keeping the transport button in step.
 * Call with the display lock held. */
void ui_transport_toggle(void);
