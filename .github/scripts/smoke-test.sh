#!/usr/bin/env bash
# Installs the APK on the CI emulator, launches it and saves logs/screenshot.
set -x
PKG=com.example.tenmoresteps
mkdir -p ci-logs
adb install -r ten-more-steps.apk > ci-logs/7-install.txt 2>&1
adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
sleep 30
if adb shell pidof "$PKG" >/dev/null; then echo "APP RUNNING after 30s" > ci-logs/7-status.txt; else echo "APP NOT RUNNING after 30s" > ci-logs/7-status.txt; fi
adb shell dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity" >> ci-logs/7-status.txt
adb exec-out screencap -p > ci-logs/8-screen.png
adb logcat -d -b crash > ci-logs/7-logcat-crash.txt
adb logcat -d > ci-logs/7-logcat-full.txt
grep -iE "AndroidRuntime|ReactNativeJS|FATAL|tenmoresteps|expo|healthconnect|Hermes" ci-logs/7-logcat-full.txt > ci-logs/7-logcat-app.txt || true
exit 0
