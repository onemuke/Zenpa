#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
if [ ! -f android/keystore.properties ]; then
  printf '%s\n' '请用 android/keystore.properties.example 配置 Release 签名。' >&2
  exit 1
fi

if [ -z "${JAVA_HOME:-}" ] && [ "$(uname -s)" = Darwin ]; then
  if bookie_jdk=$(/usr/libexec/java_home -F -v 21 2>/dev/null); then
    export JAVA_HOME="$bookie_jdk"
  elif command -v brew >/dev/null 2>&1; then
    bookie_jdk="$(brew --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home"
    if [ -x "$bookie_jdk/bin/java" ]; then
      export JAVA_HOME="$bookie_jdk"
    fi
  fi
fi

npm run android:sync
(cd android && ./gradlew assembleRelease)
printf 'APK %s/android/app/build/outputs/apk/release/app-release.apk\n' "$PWD"
