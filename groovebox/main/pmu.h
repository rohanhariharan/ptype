#pragma once

#include <stdbool.h>

/* The AXP2101 power button (PWRKEY) is not a GPIO. Short presses are latched
 * in the PMU's interrupt status registers and read over I2C from the shared
 * bus. Long presses still power the board off in hardware. */

bool pmu_init(void);

/* True exactly once per short press (the status bit is cleared on read). */
bool pmu_pwrkey_short(void);
