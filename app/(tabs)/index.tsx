import { Audio } from "expo-av";
import { Accelerometer, Magnetometer } from "expo-sensors";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function App() {
  const [spookiness, setSpookiness] = useState(12);
  const [micLevel, setMicLevel] = useState("--");
  const [isMicActive, setIsMicActive] = useState(false);
  const [motionLevel, setMotionLevel] = useState("--");
  const [magValue, setMagValue] = useState("--");
  const [alertFlash, setAlertFlash] = useState(false);
  const [prankMode, setPrankMode] = useState(false);
  const [haunted, setHaunted] = useState(false);

  // disturbed = current run is visually in alert (red) OR prank mode
  const disturbed = alertFlash || prankMode;

  // refs
  const recordingRef = useRef<Audio.Recording | null>(null);
  const lastLogRef = useRef<number>(0); // high-activity log cooldown
  const hasInjectedHauntedLogRef = useRef(false);
  const hasShownItSeesYouRef = useRef(false);

  // passive micro-log cooldowns
  const lastMicLogRef = useRef(0);
  const lastMagLogRef = useRef(0);
  const lastMotionLogRef = useRef(0);

  // animated pulse
  const pulseAnim = useRef(new Animated.Value(0)).current;

  const [logItems, setLogItems] = useState([
    { time: "22:14:03", msg: "system online" },
    { time: "22:14:07", msg: "baseline field stable" },
  ]);

  const clamp = (v: number, min: number, max: number) =>
    Math.max(min, Math.min(max, v));

  const normalize = (value: string, min: number, max: number) => {
    let valueAsNumber = Number(value);
    if (!Number.isFinite(valueAsNumber)) {
      valueAsNumber = min;
    }
    const clamped = clamp(valueAsNumber, min, max);
    const range = max - min || 1;
    return ((clamped - min) / range) * 100;
  };

  const addLogItem = (msg: string) => {
    const ts = new Date().toLocaleTimeString("en-GB", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setLogItems((prev) => [{ time: ts, msg }, ...prev]);
  };

  const triggerFlash = () => {
    setAlertFlash(true);
    setTimeout(() => {
      setAlertFlash(false);
    }, 1000);
  };

  // high activity = big spike (>70)
  const handleHighActivity = () => {
    const now = Date.now();
    // rate-limit scream logs
    if (now - lastLogRef.current < 2000) {
      triggerFlash();
      return;
    }

    lastLogRef.current = now;
    triggerFlash();
    Vibration.vibrate(200);

    // log pool (dramatic)
    const basePool = [
      "entity signature approaching",
      "temperature dip: localized cold spot",
      "auditory distortion at 440Hz",
      "WARNING: do not engage",
      "magnetic field spike near you",
      "vocal anomaly detected",
      "pressure shift in surrounding area",
      "localized kinetic disturbance",
    ];

    let chosenMsg: string;

    // rare escalation line — only AFTER we're haunted, once per run
    if (haunted && !hasShownItSeesYouRef.current && Math.random() < 0.3) {
      hasShownItSeesYouRef.current = true;
      chosenMsg = "it sees you.";
    } else {
      chosenMsg = basePool[Math.floor(Math.random() * basePool.length)];
    }

    addLogItem(chosenMsg);
  };

  // radar pulse animation (infinite)
  useEffect(() => {
    const runPulse = () => {
      pulseAnim.setValue(0);
      Animated.timing(pulseAnim, {
        toValue: 1,
        duration: 2000,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        runPulse();
      });
    };
    runPulse();
  }, [pulseAnim]);

  // sensors
  useEffect(() => {
    if (Platform.OS === "web") {
      const fakeId = setInterval(() => {
        setMotionLevel((Math.random() * 10 - 5).toString());
        setMagValue((Math.random() * 10 - 5).toString());
      }, 1000);
      return () => clearInterval(fakeId);
    }

    Accelerometer.setUpdateInterval(200);
    Magnetometer.setUpdateInterval(200);

    const accelSub = Accelerometer.addListener(({ x, y, z }) => {
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      setMotionLevel(magnitude.toString());
    });

    const magSub = Magnetometer.addListener(({ x, y, z }) => {
      const strength = Math.sqrt(x * x + y * y + z * z);
      setMagValue(strength.toString());
    });

    return () => {
      accelSub && accelSub.remove();
      magSub && magSub.remove();
    };
  }, []);

  // mic
  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const startRecording = async () => {
      try {
        const permission = await Audio.requestPermissionsAsync();
        if (!permission.granted) {
          console.warn("Microphone permission not granted");
          setIsMicActive(false);
          return;
        }

        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        });

        const { recording } = await Audio.Recording.createAsync(
          Audio.RecordingOptionsPresets.HIGH_QUALITY
        );

        recordingRef.current = recording;
        setIsMicActive(true);

        intervalId = setInterval(async () => {
          if (!recordingRef.current) return;
          try {
            const status = await recordingRef.current.getStatusAsync();
            if (status.isRecording) {
              let level = 0;
              const db = status.metering;
              if (typeof db === "number") {
                const normalized = ((db - -60) / (0 - -60)) * 100;
                level = Math.max(0, Math.min(100, normalized));
              } else {
                // fallback / android / web
                level = 15 + Math.random() * 15;
              }
              setMicLevel(Math.round(level).toString());
            }
          } catch (err) {
            console.warn("Error polling mic level:", err);
          }
        }, 100);
      } catch (err) {
        console.warn("Could not start recording:", err);
        setIsMicActive(false);
      }
    };

    startRecording();

    return () => {
      if (intervalId) clearInterval(intervalId);
      (async () => {
        if (recordingRef.current) {
          try {
            await recordingRef.current.stopAndUnloadAsync();
          } catch {
            // ignore
          }
          recordingRef.current = null;
        }
      })();
    };
  }, []);

  // main spookiness loop + passive logs + haunt trigger
  useEffect(() => {
    const micNorm = normalize(micLevel, 0, 100);
    const motNorm = normalize(motionLevel, 0, 20);
    const magNorm = normalize(magValue, 0, 100);

    let score = magNorm * 0.4 + micNorm * 0.4 + motNorm * 0.2;

    if (prankMode) {
      score += Math.random() * 40;
    }

    score = clamp(score, 0, 100);
    const rounded = Math.round(score);

    setSpookiness(rounded);

    // 1) real disturbance
    if (rounded > 70) {
      handleHighActivity();
    }

    // 2) haunt threshold
    if (rounded > 80 && !haunted) {
      setHaunted(true);

      if (!hasInjectedHauntedLogRef.current) {
        hasInjectedHauntedLogRef.current = true;

        const creepyTs = "??:??:??";
        const newStuff = [
          { time: creepyTs, msg: "connection accepted" },
          { time: creepyTs, msg: "it can hear you now" },
        ];
        setLogItems((prev) => [...newStuff, ...prev]);
      }
    }

    // 3) passive micro-logs (only when not screaming)
    if (rounded < 70) {
      const now = Date.now();

      // mic-based
      if (micNorm > 35 && now - lastMicLogRef.current > 5000) {
        lastMicLogRef.current = now;
        const micMsgs = [
          "whisper-like pattern detected nearby",
          "unintelligible vocal content (proximity <1m)",
          "auditory distortion at 440Hz",
        ];
        const chosen = micMsgs[Math.floor(Math.random() * micMsgs.length)];
        addLogItem(chosen);
      }

      // magnetometer-based
      if (magNorm > 40 && now - lastMagLogRef.current > 5000) {
        lastMagLogRef.current = now;
        const magMsgs = [
          "magnetic anomaly outside baseline",
          "localized interference field forming",
        ];
        const chosen = magMsgs[Math.floor(Math.random() * magMsgs.length)];
        addLogItem(chosen);
      }

      // motion-based
      if (motNorm > 50 && now - lastMotionLogRef.current > 5000) {
        lastMotionLogRef.current = now;
        const motionMsgs = [
          "impact registered",
          "sudden displacement detected",
          "kinetic disturbance in progress",
        ];
        const chosen =
          motionMsgs[Math.floor(Math.random() * motionMsgs.length)];
        addLogItem(chosen);
      }
    }
  }, [micLevel, motionLevel, magValue, prankMode, haunted, normalize, clamp]);

  const togglePrankMode = () => {
    setPrankMode((prev) => !prev);
  };

  // animated pulse derived values
  const pulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.6],
  });

  const pulseOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.6, 0],
  });

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      {alertFlash && <View style={styles.flashOverlay} />}

      {/* HEADER */}
      <View style={styles.headerRow}>
        <View style={{ flexDirection: "column" }}>
          <Text
            style={[styles.titleText, haunted ? styles.hauntedTitleText : null]}
          >
            GHOST SCANNER v0.1
          </Text>

          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                haunted
                  ? { backgroundColor: "#00f0ff" }
                  : disturbed
                  ? { backgroundColor: "#ff0033" }
                  : { backgroundColor: "#00ff66" },
              ]}
            />
            <Text
              style={[
                styles.statusText,
                haunted ? styles.hauntedStatusText : null,
              ]}
            >
              {haunted
                ? "LINK ESTABLISHED"
                : disturbed
                ? "DISTURBANCE"
                : "ONLINE"}
            </Text>
          </View>

          {prankMode && (
            <Text style={styles.prankSubtitleText}>SUMMONING CHANNEL OPEN</Text>
          )}
        </View>

        <View style={styles.scoreContainer}>
          <Text style={styles.scoreNumber}>{spookiness}</Text>
          <Text style={styles.scoreMax}>/100</Text>
          <Text style={styles.scoreLabel}>Spookiness</Text>
        </View>
      </View>

      {/* RADAR */}
      <View style={styles.radarCard}>
        <View style={{ alignItems: "center", justifyContent: "center" }}>
          {/* animated pulse ring behind */}
          <Animated.View
            style={[
              styles.radarPulse,
              haunted
                ? {
                    backgroundColor: "rgba(0,240,255,0.15)",
                    borderColor: "#00f0ff",
                  }
                : alertFlash
                ? {
                    backgroundColor: "rgba(255,0,50,0.25)",
                    borderColor: "#ff0033",
                  }
                : {
                    backgroundColor: "rgba(80,80,255,0.25)",
                    borderColor: "#4f4fff",
                  },
              {
                opacity: pulseOpacity,
                transform: [{ scale: pulseScale }],
              },
            ]}
          />

          {/* main radar */}
          <View
            style={[
              styles.radarCircle,
              haunted
                ? {
                    borderColor: "#00f0ff",
                    backgroundColor: "#001b1f",
                    shadowColor: "#00f0ff",
                    shadowOffset: { width: 0, height: 0 },
                    shadowOpacity: 0.8,
                    shadowRadius: 12,
                    elevation: 10,
                  }
                : null,
            ]}
          >
            <Text
              style={[
                styles.radarScore,
                haunted ? styles.hauntedRadarScore : null,
              ]}
            >
              {spookiness}
            </Text>
            <Text
              style={[styles.radarSub, haunted ? styles.hauntedRadarSub : null]}
              numberOfLines={1}
            >
              {haunted ? "link channel active" : "paranormal index"}
            </Text>
          </View>
        </View>

        {prankMode && (
          <View style={styles.prankStrip}>
            <Text style={styles.prankStripText}>manual excitation enabled</Text>
          </View>
        )}

        <View style={styles.readingsBlock}>
          <Text style={styles.readingLine}>
            <Text style={styles.readingLabel}>Magnetic:</Text> {magValue} μT
          </Text>
          <Text style={styles.readingLine}>
            <Text style={styles.readingLabel}>Sound Level:</Text>{" "}
            {isMicActive ? `${micLevel} dB` : "--"}
          </Text>
          <Text style={styles.readingLine}>
            <Text style={styles.readingLabel}>Movement:</Text> {motionLevel}{" "}
            m/s²
          </Text>
        </View>
      </View>

      {/* LOG + PRANK TOGGLE */}
      <View style={styles.bottomArea}>
        <Text style={styles.logHeader}>ACTIVITY LOG</Text>

        <ScrollView style={styles.logScroll}>
          {logItems.map((item, idx) => (
            <Text key={idx} style={styles.logLine}>
              [{item.time}] {item.msg}
            </Text>
          ))}
        </ScrollView>

        {haunted && (
          <View style={styles.hauntedFooterBar}>
            <Text style={styles.hauntedFooterText}>
              CHANNEL LOCKED - BIDIRECTIONAL LINK ACTIVE
            </Text>
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.prankButton,
            prankMode ? styles.prankOn : styles.prankOff,
          ]}
          onPress={togglePrankMode}
          activeOpacity={0.8}
        >
          <Text style={styles.prankButtonText}>
            {prankMode ? "PRANK MODE: SUMMONING" : "PRANK MODE: OFF"}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#050508",
    padding: 16,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 24,
  },
  titleText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: 1,
  },
  hauntedTitleText: {
    color: "#00f0ff",
    textShadowColor: "#00f0ff",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    marginRight: 8,
  },
  statusText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "500",
  },
  hauntedStatusText: {
    color: "#00f0ff",
    textShadowColor: "#00f0ff",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
    letterSpacing: 1,
  },
  scoreContainer: {
    alignItems: "flex-end",
  },
  scoreNumber: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "700",
    lineHeight: 32,
  },
  scoreMax: {
    color: "#888",
    fontSize: 14,
    marginTop: 4,
  },
  scoreLabel: {
    color: "#666",
    fontSize: 12,
    marginTop: 2,
    letterSpacing: 0.5,
  },
  radarCard: {
    backgroundColor: "#0a0a12",
    borderColor: "#2b2b40",
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
  },
  radarCircle: {
    width: 160,
    height: 160,
    borderRadius: 999,
    borderColor: "#4f4fff",
    borderWidth: 2,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    backgroundColor: "#0f0f2a",
  },
  radarScore: {
    color: "#fff",
    fontSize: 40,
    fontWeight: "700",
    lineHeight: 44,
  },
  hauntedRadarScore: {
    color: "#00f0ff",
    textShadowColor: "#00f0ff",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 10,
  },
  radarSub: {
    color: "#7a7aff",
    fontSize: 13,
    marginTop: 4,
    letterSpacing: 0.5,
  },
  hauntedRadarSub: {
    color: "#00f0ff",
  },
  radarPulse: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 999,
    borderWidth: 2,
  },
  prankSubtitleText: {
    color: "#b300ff",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 4,
    letterSpacing: 1,
  },
  prankStrip: {
    alignSelf: "center",
    backgroundColor: "#2b0038",
    borderColor: "#ff00aa",
    borderWidth: 1,
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginTop: 8,
    marginBottom: 12,
    shadowColor: "#ff00aa",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 6,
  },
  prankStripText: {
    color: "#ff00ee",
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
    textAlign: "center",
  },
  readingsBlock: {
    marginTop: 8,
  },
  readingLine: {
    color: "#ccc",
    fontSize: 16,
    marginBottom: 6,
  },
  readingLabel: {
    color: "#fff",
    fontWeight: "600",
  },
  bottomArea: {
    flex: 1,
    borderColor: "#2b2b40",
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: "#0a0a12",
    padding: 16,
  },
  logHeader: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 8,
    letterSpacing: 1,
  },
  logScroll: {
    flex: 1,
    backgroundColor: "#000",
    borderRadius: 8,
    padding: 12,
    borderColor: "#2b2b40",
    borderWidth: 1,
    marginBottom: 16,
  },
  logLine: {
    color: "#0aff9d",
    fontSize: 13,
    fontFamily: Platform?.OS === "ios" ? "Courier" : "monospace",
    marginBottom: 4,
  },
  hauntedFooterBar: {
    borderColor: "#00f0ff",
    borderWidth: 1,
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: "#001015",
    marginBottom: 12,
    shadowColor: "#00f0ff",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 8,
  },
  hauntedFooterText: {
    color: "#00f0ff",
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
    letterSpacing: 0.5,
  },
  prankButton: {
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: "center",
  },
  prankOff: {
    backgroundColor: "#222",
    borderColor: "#555",
    borderWidth: 1,
  },
  prankOn: {
    backgroundColor: "#4b005a",
    borderColor: "#ff00aa",
    borderWidth: 1,
    shadowColor: "#ff00aa",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 12,
    elevation: 8,
  },
  prankButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  flashOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(255, 0, 0, 0.25)",
    borderWidth: 2,
    borderColor: "#ff0033",
  },
});
