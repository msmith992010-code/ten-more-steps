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
# Tap "Connect Health Connect" if it is showing, to test the permission flow.
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml ci-logs/8-ui.xml >/dev/null 2>&1
B=$(grep -o 'text="Connect Health Connect"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' ci-logs/8-ui.xml | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | head -1)
if [ -n "$B" ]; then
  read X1 Y1 X2 Y2 < <(echo "$B" | tr -c '0-9' ' ')
  adb shell input tap $(( (X1+X2)/2 )) $(( (Y1+Y2)/2 ))
  sleep 10
  adb exec-out screencap -p > ci-logs/9-after-connect.png
  if adb shell pidof "$PKG" >/dev/null; then echo "Tapped Connect: app still running" >> ci-logs/7-status.txt; else echo "Tapped Connect: APP DIED" >> ci-logs/7-status.txt; fi
  adb shell dumpsys activity activities | grep -E "topResumedActivity" >> ci-logs/7-status.txt
else
  echo "Connect button not found" >> ci-logs/7-status.txt
fi
adb logcat -d -b crash > ci-logs/7-logcat-crash.txt
adb logcat -d > ci-logs/7-logcat-full.txt
grep -iE "AndroidRuntime|ReactNativeJS|FATAL|tenmoresteps|expo|healthconnect|Hermes" ci-logs/7-logcat-full.txt > ci-logs/7-logcat-app.txt || true
exit 0
