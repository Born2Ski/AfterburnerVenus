import QtQuick

// Every text of the page. The English is here, the translations are in Afterburner_<language>.ts: they follow the GX
// language (Settings > General > Language); a language without a file gets English. build_plugin.py checks that every
// word is translated. States, errors and days of the next start come from the flow, in its own language.
QtObject {
	//% "Heater"
	readonly property string heater_: qsTrId("afterburner_heater")
	//% "Target"
	readonly property string target_: qsTrId("afterburner_target")
	//% "Heat power"
	readonly property string heatPower_: qsTrId("afterburner_heat_power")
	//% "Cabin %1 °C"
	readonly property string cabin_: qsTrId("afterburner_cabin")
	//% "Start"
	readonly property string start_: qsTrId("afterburner_start")
	//% "Stop"
	readonly property string stop_: qsTrId("afterburner_stop")
	//% "On"
	readonly property string on_: qsTrId("afterburner_on")
	//% "Off"
	readonly property string off_: qsTrId("afterburner_off")
	//% "OK"
	readonly property string ok_: qsTrId("afterburner_ok")
	//% "Cancel"
	readonly property string cancel_: qsTrId("afterburner_cancel")
	//% "Save"
	readonly property string save_: qsTrId("afterburner_save")
	//% "Heater body"
	readonly property string body_: qsTrId("afterburner_body")
	//% "Fan"
	readonly property string fan_: qsTrId("afterburner_fan")
	//% "rpm"
	readonly property string rpm_: qsTrId("afterburner_rpm")
	//% "Glow plug"
	readonly property string glowPlug_: qsTrId("afterburner_glow_plug")
	//% "Altitude"
	readonly property string altitude_: qsTrId("afterburner_altitude")
	//% "Glow"
	readonly property string stepGlow_: qsTrId("afterburner_step_glow")
	//% "Ignite"
	readonly property string stepIgnite_: qsTrId("afterburner_step_ignite")
	//% "Flame"
	readonly property string stepFlame_: qsTrId("afterburner_step_flame")
	//% "Running"
	readonly property string stepRunning_: qsTrId("afterburner_step_running")
	//% "Stopping"
	readonly property string stepStopping_: qsTrId("afterburner_step_stopping")
	//% "Shut down"
	readonly property string stepShutDown_: qsTrId("afterburner_step_shut_down")
	//% "Cool"
	readonly property string stepCool_: qsTrId("afterburner_step_cool")
	//% "Press Start to clear the error and try again"
	readonly property string clearError_: qsTrId("afterburner_clear_error")
	//% "Starts in %1"
	readonly property string startsIn_: qsTrId("afterburner_starts_in")
	//% "Stops in %1"
	readonly property string stopsIn_: qsTrId("afterburner_stops_in")
	//% "Next start %1"
	readonly property string nextStart_: qsTrId("afterburner_next_start")
	//% "%1 min"
	readonly property string minutes_: qsTrId("afterburner_minutes")
	//% "%1 h"
	readonly property string hours_: qsTrId("afterburner_hours")
	//% "%1 h %2 min"
	readonly property string hoursMinutes_: qsTrId("afterburner_hours_minutes")
	//% "%1 h %2"
	readonly property string hoursMinutesShort_: qsTrId("afterburner_hours_minutes_short")
	//% "Delayed start"
	readonly property string delayedStart_: qsTrId("afterburner_delayed_start")
	//% "Delayed stop"
	readonly property string delayedStop_: qsTrId("afterburner_delayed_stop")
	//% "Schedule"
	readonly property string schedule_: qsTrId("afterburner_schedule")
	//% "No starts"
	readonly property string noStarts_: qsTrId("afterburner_no_starts")
	//% "Frost"
	readonly property string frost_: qsTrId("afterburner_frost")
	//% "Below %1 °C"
	readonly property string below_: qsTrId("afterburner_below")
	//% "Not set"
	readonly property string notSet_: qsTrId("afterburner_not_set")
	//% "Starts %1"
	readonly property string startsAt_: qsTrId("afterburner_starts_at")
	//% "Stops %1"
	readonly property string stopsAt_: qsTrId("afterburner_stops_at")
	//% "Start the heater in…"
	readonly property string startHeaterIn_: qsTrId("afterburner_start_heater_in")
	//% "Stop the heater in…"
	readonly property string stopHeaterIn_: qsTrId("afterburner_stop_heater_in")
	//% "Frost protection"
	readonly property string frostProtection_: qsTrId("afterburner_frost_protection")
	//% "Reading the settings from the heater…"
	readonly property string readingSettings_: qsTrId("afterburner_reading_settings")
	//% "The heater starts itself when it gets too cold"
	readonly property string frostIsOn_: qsTrId("afterburner_frost_is_on")
	//% "Off: the heater does not start itself"
	readonly property string frostIsOff_: qsTrId("afterburner_frost_is_off")
	//% "start"
	readonly property string knobStart_: qsTrId("afterburner_knob_start")
	//% "target"
	readonly property string knobTarget_: qsTrId("afterburner_knob_target")
	//% "Warm to %1, then stop"
	readonly property string warmTo_: qsTrId("afterburner_warm_to")
	//% "Warm to the target, then stop"
	readonly property string warmToTarget_: qsTrId("afterburner_warm_to_target")
	//% "Hold %1"
	readonly property string hold_: qsTrId("afterburner_hold")
	//% "Hold the target"
	readonly property string holdTarget_: qsTrId("afterburner_hold_target")
	//% "Hold the usual %1"
	readonly property string holdUsual_: qsTrId("afterburner_hold_usual")
	//% "Hold the usual power"
	readonly property string holdUsualPower_: qsTrId("afterburner_hold_usual_power")
	//% "Max power"
	readonly property string maxPower_: qsTrId("afterburner_max_power")
	//% "Soak time"
	readonly property string soakTime_: qsTrId("afterburner_soak_time")
	//% "Allowed hours"
	readonly property string allowedHours_: qsTrId("afterburner_allowed_hours")
	//% "Always"
	readonly property string always_: qsTrId("afterburner_always")
	//% "Set hours"
	readonly property string setHours_: qsTrId("afterburner_set_hours")
	//% "Allowed from"
	readonly property string allowedFrom_: qsTrId("afterburner_allowed_from")
	//% "Allowed until"
	readonly property string allowedUntil_: qsTrId("afterburner_allowed_until")
	//% "Not found"
	readonly property string notFound_: qsTrId("afterburner_not_found")
	//% "Afterburner flow not found"
	readonly property string flowNotFound_: qsTrId("afterburner_flow_not_found")
	//% "Afterburner flow too old"
	readonly property string flowTooOld_: qsTrId("afterburner_flow_too_old")
	//% "Heater offline"
	readonly property string heaterOffline_: qsTrId("afterburner_heater_offline")
	//% "Check that Node-RED is on and the Afterburner flow is installed"
	readonly property string checkFlow_: qsTrId("afterburner_check_flow")
	//% "This page needs the flow that came with it"
	readonly property string needsFlow_: qsTrId("afterburner_needs_flow")
	//% "Check its power and its Wi-Fi connection"
	readonly property string checkHeater_: qsTrId("afterburner_check_heater")
	//% "Heater clock %1"
	readonly property string heaterClock_: qsTrId("afterburner_heater_clock")
	//% "Synced with GX"
	readonly property string synced_: qsTrId("afterburner_synced")
	//% "Sync with GX"
	readonly property string sync_: qsTrId("afterburner_sync")
	//% "Set"
	readonly property string set_: qsTrId("afterburner_set")
	//% "Power"
	readonly property string power_: qsTrId("afterburner_power")
	//% "Power"
	readonly property string powerShort_: qsTrId("afterburner_power_short")
	//% "MTWTFSS"
	readonly property string dayLetters_: qsTrId("afterburner_day_letters")
	//% "Once"
	readonly property string once_: qsTrId("afterburner_once")
	//% "Add timer"
	readonly property string addTimer_: qsTrId("afterburner_add_timer")
	//% "Reading the timers from the heater…"
	readonly property string readingTimers_: qsTrId("afterburner_reading_timers")
	//% "Not saved: no answer from the heater"
	readonly property string notSaved_: qsTrId("afterburner_not_saved")
	//% "Overlaps timer %1, so the heater switched it off"
	readonly property string overlaps_: qsTrId("afterburner_overlaps")
	//% "Timer %1"
	readonly property string timer_: qsTrId("afterburner_timer")
	//% "Saving…"
	readonly property string saving_: qsTrId("afterburner_saving")
	//% "Reading the timer from the heater…"
	readonly property string readingTimer_: qsTrId("afterburner_reading_timer")
	//% "Start and stop"
	readonly property string startAndStop_: qsTrId("afterburner_start_and_stop")
	//% "Start only"
	readonly property string startOnly_: qsTrId("afterburner_start_only")
	//% "Stop only"
	readonly property string stopOnly_: qsTrId("afterburner_stop_only")
	//% "Set temperature"
	readonly property string setTemperature_: qsTrId("afterburner_set_temperature")
	//% "Days"
	readonly property string days_: qsTrId("afterburner_days")
	//% "Every day"
	readonly property string everyDay_: qsTrId("afterburner_every_day")
	//% "Mon–Fri"
	readonly property string monFri_: qsTrId("afterburner_mon_fri")
	//% "Sat–Sun"
	readonly property string satSun_: qsTrId("afterburner_sat_sun")
	//% "As set"
	readonly property string asSet_: qsTrId("afterburner_as_set")
	//% "Temperature"
	readonly property string temperature_: qsTrId("afterburner_temperature")
	//% "Usual"
	readonly property string usual_: qsTrId("afterburner_usual")
	//% "Save the changes to timer %1?"
	readonly property string saveChanges_: qsTrId("afterburner_save_changes")
	//% "Discard"
	readonly property string discard_: qsTrId("afterburner_discard")
	//% "Version"
	readonly property string version_: qsTrId("afterburner_version")
}
