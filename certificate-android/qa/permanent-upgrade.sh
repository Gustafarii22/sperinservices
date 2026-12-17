#!/usr/bin/env bash
# CI emulator only. Never uninstall/clear to make a failed upgrade pass.
set -euo pipefail
pkg=uk.co.sperinservices.certificates.stable.permanent
adb shell getprop ro.kernel.qemu | tr -d '\r' | grep -qx 1
adb install certificate-android/dist/first.apk
adb install certificate-android/app/build/outputs/apk/androidTest/permanent/app-permanent-androidTest.apk
# Warm the first-run Android WebView before instrumentation to reduce emulator
# FocusEvent ANRs. The installed app and its data are NOT cleared or uninstalled.
adb shell am start -n "$pkg/uk.co.sperinservices.certificates.MainActivity"
sleep 6
adb shell am force-stop "$pkg"
run_test() {
  local stage="$1" report="certificate-android/dist/upgrade-$1.txt" attempt
  for attempt in 1 2; do
    adb shell am instrument -w -e class uk.co.sperinservices.certificates.UpgradePersistenceTest -e upgradeStage "$stage" "$pkg.test/androidx.test.runner.AndroidJUnitRunner" | tee "$report"
    if grep -Fq 'OK (1 test)' "$report"; then
      grep -F 'OK (1 test)' "$report"
      return 0
    fi
    # Retry ONLY a documented emulator InputDispatch/FocusEvent timeout;
    # do not retry or suppress failed persistence assertions.
    if [[ "$attempt" == 1 ]] && grep -Eq 'Input dispatching timed out|keyDispatchingTimedOut' "$report"; then
      echo "Emulator focus timeout during $stage; retrying once with all app data intact."
      adb shell am force-stop "$pkg"
      sleep 8
      continue
    fi
    echo "Upgrade verification $stage failed; APK publication must remain blocked." >&2
    return 1
  done
  return 1
}
run_test seed
# Upgrade through the exact verified v226 baseline before the new release.
if [[ -f certificate-android/dist/intermediate.apk ]]; then
  adb shell am force-stop "$pkg"
  adb install -r certificate-android/dist/intermediate.apk
  run_test check
  cp certificate-android/dist/upgrade-check.txt certificate-android/dist/upgrade-intermediate.txt
fi
adb shell am force-stop "$pkg"
adb install -r certificate-android/dist/update.apk
run_test check
adb shell am force-stop "$pkg"
run_test reopened
if [[ "${SPERIN_VERIFY_BACKUP_ROUND_TRIP:-0}" == 1 ]]; then
  adb shell am force-stop "$pkg"
  run_test recovery
  # The test has closed its Activity. Let WebView finish asynchronous disk
  # writes before force-stopping the process, then reopen and verify every field.
  sleep 10
  adb shell am force-stop "$pkg"
  run_test edited-reopened
  adb shell am force-stop "$pkg"
  run_test minor-delivery
  adb shell am force-stop "$pkg"
fi
adb shell am instrument -w -e class uk.co.sperinservices.certificates.CertificateOrientationTest "$pkg.test/androidx.test.runner.AndroidJUnitRunner" | tee certificate-android/dist/orientation-pdf-check.txt
grep -F 'OK (1 test)' certificate-android/dist/orientation-pdf-check.txt
# Exercise actual built-in PDF Open, asynchronous page rendering and navigation
# on the same newly installed permanent APK (not a mocked browser button).
adb shell am instrument -w -e class uk.co.sperinservices.certificates.PdfPreviewActivityTest "$pkg.test/androidx.test.runner.AndroidJUnitRunner" | tee certificate-android/dist/pdf-open-check.txt
grep -F 'OK (1 test)' certificate-android/dist/pdf-open-check.txt
