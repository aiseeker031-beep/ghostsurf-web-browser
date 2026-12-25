import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  GpsMode,
  PrivacyProfile,
  PrivacySettings,
  ReferrerPolicyMode,
  UserAgentPresetId,
} from '../shared/types.ts';
import {
  alignConsistentSettings,
  checkFingerprintConsistency,
  createDefaultSettings,
  GPS_PRESETS,
  LANGUAGE_OPTIONS,
  SCREEN_PRESETS,
  TIMEZONE_OPTIONS,
  UA_PRESETS,
  validateProfileImport,
} from '../shared/privacy.ts';

interface SettingsViewProps {
  profiles: PrivacyProfile[];
  activeProfile: PrivacyProfile;
  onSelectProfile: (profileId: string) => void;
  onUpdateSettings: (nextSettings: PrivacySettings) => void;
  onCreateProfile: (name: string, preset: Exclude<UserAgentPresetId, 'custom'>) => void;
  onDeleteProfile: (profileId: string) => void;
  onImportProfiles: (imported: PrivacyProfile[]) => void;
  onRotateSession: (profileId: string) => Promise<void>;
  onClearCookies: (profileId: string) => Promise<void>;
}

interface ToggleRowProps {
  id: string;
  label: string;
  protects: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ id, label, protects, checked, onChange }) => (
  <div className="flex items-start justify-between gap-4 py-3.5 border-b border-[#1A202E] last:border-b-0">
    <div className="space-y-1 min-w-0">
      <label htmlFor={id} className="block text-sm font-medium text-[#F1F5F9] cursor-pointer">
        {label}
      </label>
      <p className="text-xs text-[#8B96A9] leading-relaxed">
        <span className="text-[#94A3B8] font-medium">What this protects:</span> {protects}
      </p>
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
        checked
          ? 'bg-teal-400 border-teal-400'
          : 'bg-[#1A202E] border-[#2E384D]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 rounded-full transition-transform ${
          checked ? 'translate-x-5 bg-[#071013]' : 'translate-x-1 bg-[#94A3B8]'
        }`}
      />
    </button>
  </div>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  profiles,
  activeProfile,
  onSelectProfile,
  onUpdateSettings,
  onCreateProfile,
  onDeleteProfile,
  onImportProfiles,
  onRotateSession,
  onClearCookies,
}) => {
  const { settings } = activeProfile;
  const consistencyIssues = checkFingerprintConsistency(settings);

  const [newProfileName, setNewProfileName] = useState('');
  const [newProfilePreset, setNewProfilePreset] =
    useState<Exclude<UserAgentPresetId, 'custom'>>('firefox-linux');
  const [profileFormError, setProfileFormError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [showPasteImport, setShowPasteImport] = useState(false);
  const [pasteJson, setPasteJson] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const patch = (partial: Partial<PrivacySettings>) => {
    onUpdateSettings({ ...settings, ...partial });
  };

  const handleSelectPreset = (presetId: UserAgentPresetId) => {
    if (presetId === 'custom') {
      patch({ userAgentPreset: 'custom' });
      return;
    }
    const preset = UA_PRESETS[presetId];
    onUpdateSettings({
      ...settings,
      userAgentPreset: presetId,
      customUserAgent: preset.userAgent,
      platform: preset.platform,
      timezone: preset.recommendedTimezone,
      language: preset.recommendedLanguage,
      screen: {
        ...settings.screen,
        width: preset.recommendedScreen.width,
        height: preset.recommendedScreen.height,
      },
    });
  };

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProfileName.trim();
    if (!trimmed) {
      setProfileFormError('Enter a profile name.');
      return;
    }
    if (profiles.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      setProfileFormError('A profile with that name already exists.');
      return;
    }
    setProfileFormError(null);
    onCreateProfile(trimmed, newProfilePreset);
    setNewProfileName('');
    setFeedbackMsg(`Created isolated profile "${trimmed}".`);
  };

  const handleExportProfiles = () => {
    const payload = JSON.stringify(profiles, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ghostsurf-profiles-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setFeedbackMsg(`Exported ${profiles.length} profile(s) to JSON.`);
  };

  const processImportText = (rawText: string) => {
    try {
      const parsed = JSON.parse(rawText);
      const result = validateProfileImport(parsed);
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      setImportError(null);
      onImportProfiles(result.profiles);
      setShowPasteImport(false);
      setPasteJson('');
      setFeedbackMsg(`Imported ${result.profiles.length} profile(s).`);
    } catch {
      setImportError('Invalid JSON syntax. Please provide valid GhostSurf profile JSON.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        processImportText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRotate = async () => {
    await onRotateSession(activeProfile.id);
    setFeedbackMsg('Rotated canvas/audio session seed and cleared isolated cookies.');
  };

  const handleClearCookies = async () => {
    await onClearCookies(activeProfile.id);
    setFeedbackMsg(`Cleared server-side cookie jar for "${activeProfile.name}".`);
  };

  return (
    <main className="h-full overflow-y-auto bg-[#0B0E14] px-6 py-8">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-8 items-start">
        {/* Left Sidebar: Profiles Management */}
        <aside aria-label="Privacy profiles" className="space-y-5 bg-[#12161F] border border-[#1E2534] rounded-xl p-5">
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-[#F8FAFC]">Profiles</h1>
            <p className="text-xs text-[#8B96A9] leading-relaxed">
              Each profile keeps its own settings, fingerprint seed, and server-side cookie jar.
            </p>
          </div>

          <ul className="divide-y divide-[#1A202E] -mx-2" aria-label="Saved profiles">
            {profiles.map((profile) => {
              const isSelected = profile.id === activeProfile.id;
              return (
                <li
                  key={profile.id}
                  className={`flex items-center justify-between gap-2 rounded-md px-3 py-2.5 transition-colors ${
                    isSelected
                      ? 'bg-teal-400/10 text-[#F8FAFC]'
                      : 'text-[#CBD5E1] hover:bg-[#171C28]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectProfile(profile.id)}
                    className="flex-1 min-w-0 text-left focus-visible:outline-none"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold truncate">{profile.name}</span>
                      {isSelected && (
                        <span className="text-[11px] font-medium text-teal-400 shrink-0">Active</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#8B96A9] font-mono truncate">
                      {profile.settings.userAgentPreset} · {profile.settings.timezone}
                    </div>
                  </button>
                  {profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProfile(profile.id)}
                      aria-label={`Delete profile ${profile.name}`}
                      className="p-1.5 rounded text-[#64748B] hover:text-rose-400 hover:bg-[#1E2534] transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {/* Create New Profile Form */}
          <form onSubmit={handleCreateProfile} className="space-y-2.5 pt-4 border-t border-[#1E2534]">
            <h2 className="text-xs font-semibold text-[#CBD5E1]">New Profile</h2>
            <div>
              <label htmlFor="new-profile-name" className="sr-only">
                Profile name
              </label>
              <input
                id="new-profile-name"
                type="text"
                value={newProfileName}
                onChange={(e) => setNewProfileName(e.target.value)}
                placeholder="e.g. Travel Linux"
                className="w-full h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:outline-none focus:border-teal-400/70"
              />
            </div>
            <div>
              <label htmlFor="new-profile-preset" className="sr-only">
                Base preset
              </label>
              <select
                id="new-profile-preset"
                value={newProfilePreset}
                onChange={(e) =>
                  setNewProfilePreset(e.target.value as Exclude<UserAgentPresetId, 'custom'>)
                }
                className="w-full h-9 px-2.5 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs text-[#E2E8F0] focus:outline-none focus:border-teal-400/70"
              >
                <option value="chrome-win">Chrome / Windows</option>
                <option value="firefox-linux">Firefox / Linux</option>
                <option value="safari-mac">Safari / macOS</option>
              </select>
            </div>
            {profileFormError && (
              <p role="alert" className="text-xs text-rose-400">
                {profileFormError}
              </p>
            )}
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-md bg-teal-400 text-[#071013] text-xs font-semibold hover:bg-teal-300 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create Profile</span>
            </button>
          </form>

          {/* Export / Import / Rotate Actions */}
          <div className="space-y-2 pt-4 border-t border-[#1E2534]">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportProfiles}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md bg-[#181D29] border border-[#252C3D] text-xs text-[#E2E8F0] hover:border-[#3A4660] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md bg-[#181D29] border border-[#252C3D] text-xs text-[#E2E8F0] hover:border-[#3A4660] transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Import File</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Import profile JSON file"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowPasteImport((v) => !v)}
              className="w-full h-8 px-3 rounded-md bg-transparent border border-[#252C3D] text-xs text-[#94A3B8] hover:text-[#F1F5F9] hover:border-[#3A4660] transition-colors"
            >
              {showPasteImport ? 'Hide JSON Paste Box' : 'Paste Profile JSON'}
            </button>

            {showPasteImport && (
              <div className="space-y-2 pt-1">
                <label htmlFor="paste-profile-json" className="sr-only">
                  Paste profile JSON
                </label>
                <textarea
                  id="paste-profile-json"
                  rows={4}
                  value={pasteJson}
                  onChange={(e) => setPasteJson(e.target.value)}
                  placeholder='{"name":"Custom","settings":{...}}'
                  className="w-full p-2 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono text-[#E2E8F0] focus:outline-none focus:border-teal-400/70"
                />
                <button
                  type="button"
                  onClick={() => processImportText(pasteJson)}
                  className="w-full h-8 rounded-md bg-[#1E2534] text-xs font-medium text-teal-300 hover:bg-[#273145]"
                >
                  Apply Imported JSON
                </button>
              </div>
            )}

            {importError && (
              <p role="alert" className="text-xs text-rose-400">
                {importError}
              </p>
            )}

            <button
              type="button"
              onClick={handleRotate}
              className="w-full inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md bg-[#181D29] border border-[#252C3D] text-xs text-teal-300 hover:border-teal-400/40 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Rotate Session Seed &amp; Cookies</span>
            </button>
          </div>
        </aside>

        {/* Main Settings Column */}
        <div className="space-y-6 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="min-w-0 flex-1 max-w-2xl">
              <h2 className="text-xl font-semibold text-[#F8FAFC]">
                Privacy Settings — {activeProfile.name}
              </h2>
              <p className="text-xs text-[#8B96A9] mt-1 leading-relaxed">
                Every protection is independently toggleable and persists across restarts. Changes apply to
                both gateway request headers and the pre-injected page shim.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings(createDefaultSettings('chrome-win'))}
              className="self-start h-8 px-3 rounded-md bg-[#12161F] border border-[#252C3D] text-xs text-[#CBD5E1] hover:border-[#3A4660] transition-colors whitespace-nowrap shrink-0"
            >
              Reset Defaults
            </button>
          </div>

          {feedbackMsg && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-teal-950/40 border border-teal-500/30 text-xs text-teal-200"
            >
              <span>{feedbackMsg}</span>
              <button
                type="button"
                onClick={() => setFeedbackMsg(null)}
                className="text-teal-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Fingerprint Consistency Audit */}
          <section
            aria-label="Fingerprint consistency check"
            className={`p-4 rounded-xl border ${
              consistencyIssues.length === 0
                ? 'bg-[#12161F] border-[#1E2534]'
                : 'bg-amber-950/25 border-amber-500/35'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {consistencyIssues.length === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                )}
                <div>
                  <div className="text-sm font-medium text-[#F1F5F9]">
                    {consistencyIssues.length === 0
                      ? 'Fingerprint Consistency Verified'
                      : `${consistencyIssues.length} Fingerprint Consistency Warning(s)`}
                  </div>
                  <p className="text-xs text-[#94A3B8]">
                    {consistencyIssues.length === 0
                      ? 'User-Agent, navigator.platform, locale, timezone, and screen metrics agree with each other.'
                      : 'Inconsistent spoofed attributes (such as Safari on Windows or mismatched locale/timezone) stand out to anti-bot trackers.'}
                  </p>
                </div>
              </div>
              {consistencyIssues.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings(alignConsistentSettings(settings));
                    setFeedbackMsg('Aligned platform, timezone, locale, and screen settings consistently.');
                  }}
                  className="h-8 px-3.5 rounded-md bg-amber-400 text-[#0B0E14] text-xs font-semibold hover:bg-amber-300 transition-colors whitespace-nowrap"
                >
                  Align Consistently
                </button>
              )}
            </div>
            {consistencyIssues.length > 0 && (
              <ul className="mt-3 pt-3 border-t border-amber-500/20 space-y-1.5 text-xs text-amber-200/90">
                {consistencyIssues.map((issue) => (
                  <li key={issue.id}>
                    <strong className="font-medium text-amber-100">{issue.title}:</strong> {issue.detail}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Group 1: User-Agent & Platform Identity */}
          <section className="bg-[#12161F] border border-[#1E2534] rounded-xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">1. Custom User-Agent &amp; Platform</h3>
              <p className="text-xs text-[#8B96A9]">
                <span className="text-[#94A3B8] font-medium">What this protects:</span> Masks your real OS
                and browser version consistently in both server-side HTTP headers and client-side
                navigator.userAgent, navigator.platform, and userAgentData.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="User-Agent presets">
              {(
                [
                  ['chrome-win', 'Chrome / Windows'],
                  ['firefox-linux', 'Firefox / Linux'],
                  ['safari-mac', 'Safari / macOS'],
                  ['custom', 'Custom UA'],
                ] as Array<[UserAgentPresetId, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectPreset(id)}
                  className={`h-8 px-3 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                    settings.userAgentPreset === id
                      ? 'bg-teal-400/15 border-teal-400/50 text-teal-200'
                      : 'bg-[#0B0E14] border-[#252C3D] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_200px] gap-3">
              <div>
                <label htmlFor="custom-ua-input" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  User-Agent String
                </label>
                <input
                  id="custom-ua-input"
                  type="text"
                  value={
                    settings.userAgentPreset === 'custom'
                      ? settings.customUserAgent
                      : UA_PRESETS[settings.userAgentPreset].userAgent
                  }
                  onChange={(e) =>
                    patch({ userAgentPreset: 'custom', customUserAgent: e.target.value })
                  }
                  className="w-full h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono text-[#E2E8F0] focus:outline-none focus:border-teal-400/70"
                />
              </div>
              <div>
                <label htmlFor="platform-input" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  navigator.platform
                </label>
                <input
                  id="platform-input"
                  type="text"
                  value={settings.platform}
                  onChange={(e) => patch({ platform: e.target.value })}
                  className="w-full h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono text-[#E2E8F0] focus:outline-none focus:border-teal-400/70"
                />
              </div>
            </div>
          </section>

          {/* Group 2: Core Anti-Fingerprinting & Leak Guards */}
          <section className="bg-[#12161F] border border-[#1E2534] rounded-xl p-5">
            <h3 className="text-sm font-semibold text-[#F8FAFC] mb-2">
              2. WebRTC, Canvas &amp; Audio Fingerprint Guards
            </h3>
            <ToggleRow
              id="toggle-webrtc"
              label="WebRTC IP Leak Protection"
              protects="Stubs RTCPeerConnection and strips ICE host candidates so sites cannot bypass your proxy to discover your local LAN or real public IP address."
              checked={settings.webrtcProtection}
              onChange={(v) => patch({ webrtcProtection: v })}
            />
            <ToggleRow
              id="toggle-canvas"
              label="Canvas Fingerprint Noise"
              protects="Injects deterministic per-profile and per-session pixel noise into toDataURL, toBlob, and getImageData so GPU/font rendering hashes change across profiles and sessions."
              checked={settings.canvasProtection}
              onChange={(v) => patch({ canvasProtection: v })}
            />
            <ToggleRow
              id="toggle-audio"
              label="Audio Fingerprint Perturbation"
              protects="Subtly perturbs OfflineAudioContext, AudioBuffer.getChannelData, and AnalyserNode frequency arrays to prevent hardware audio-stack fingerprinting."
              checked={settings.audioProtection}
              onChange={(v) => patch({ audioProtection: v })}
            />
          </section>

          {/* Group 3: Geolocation / GPS */}
          <section className="bg-[#12161F] border border-[#1E2534] rounded-xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">3. GPS / Geolocation Guard</h3>
              <p className="text-xs text-[#8B96A9]">
                <span className="text-[#94A3B8] font-medium">What this protects:</span> Prevents sites from
                reading your browser&apos;s physical GPS/Wi-Fi coordinates by denying permission or returning
                chosen spoofed coordinates.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Geolocation mode">
              {(
                [
                  ['deny', 'Deny Geolocation'],
                  ['spoof', 'Spoof Custom Coordinates'],
                  ['off', 'Off (Browser Default)'],
                ] as Array<[GpsMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => patch({ gps: { ...settings.gps, mode } })}
                  className={`h-8 px-3 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                    settings.gps.mode === mode
                      ? 'bg-teal-400/15 border-teal-400/50 text-teal-200'
                      : 'bg-[#0B0E14] border-[#252C3D] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {settings.gps.mode === 'spoof' && (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap gap-1.5">
                  {GPS_PRESETS.map((city) => (
                    <button
                      key={city.label}
                      type="button"
                      onClick={() =>
                        patch({
                          gps: {
                            mode: 'spoof',
                            latitude: city.latitude,
                            longitude: city.longitude,
                            accuracy: city.accuracy,
                          },
                        })
                      }
                      className="h-7 px-2.5 rounded bg-[#0B0E14] border border-[#252C3D] text-[11px] text-[#CBD5E1] hover:border-teal-400/50"
                    >
                      {city.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="gps-lat" className="block text-xs text-[#CBD5E1] mb-1">
                      Latitude (-90 to 90)
                    </label>
                    <input
                      id="gps-lat"
                      type="number"
                      step="0.0001"
                      min={-90}
                      max={90}
                      value={settings.gps.latitude}
                      onChange={(e) =>
                        patch({
                          gps: { ...settings.gps, latitude: Number(e.target.value) || 0 },
                        })
                      }
                      className="w-full h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono tabular-nums text-[#E2E8F0]"
                    />
                  </div>
                  <div>
                    <label htmlFor="gps-lng" className="block text-xs text-[#CBD5E1] mb-1">
                      Longitude (-180 to 180)
                    </label>
                    <input
                      id="gps-lng"
                      type="number"
                      step="0.0001"
                      min={-180}
                      max={180}
                      value={settings.gps.longitude}
                      onChange={(e) =>
                        patch({
                          gps: { ...settings.gps, longitude: Number(e.target.value) || 0 },
                        })
                      }
                      className="w-full h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono tabular-nums text-[#E2E8F0]"
                    />
                  </div>
                  <div>
                    <label htmlFor="gps-acc" className="block text-xs text-[#CBD5E1] mb-1">
                      Accuracy (meters)
                    </label>
                    <input
                      id="gps-acc"
                      type="number"
                      min={1}
                      max={10000}
                      value={settings.gps.accuracy}
                      onChange={(e) =>
                        patch({
                          gps: {
                            ...settings.gps,
                            accuracy: Math.max(1, Number(e.target.value) || 25),
                          },
                        })
                      }
                      className="w-full h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono tabular-nums text-[#E2E8F0]"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Group 4: Locale, Timezone & Screen Resolution */}
          <section className="bg-[#12161F] border border-[#1E2534] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">
              4. Timezone, Language &amp; Screen Resolution
            </h3>

            <ToggleRow
              id="toggle-timezone"
              label="Timezone Spoofing"
              protects="Overrides Intl.DateTimeFormat and Date.getTimezoneOffset so trackers cannot infer your geographic region from your system clock offset."
              checked={settings.timezoneSpoofing}
              onChange={(v) => patch({ timezoneSpoofing: v })}
            />
            {settings.timezoneSpoofing && (
              <div className="pb-2">
                <label htmlFor="timezone-select" className="block text-xs text-[#CBD5E1] mb-1">
                  Spoofed IANA Timezone
                </label>
                <select
                  id="timezone-select"
                  value={settings.timezone}
                  onChange={(e) => patch({ timezone: e.target.value })}
                  className="w-full sm:w-80 h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs text-[#E2E8F0]"
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.value} value={tz.value} className="bg-[#12161F]">
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <ToggleRow
              id="toggle-language"
              label="Language & Accept-Language Spoofing"
              protects="Aligns navigator.language, navigator.languages, and HTTP Accept-Language headers so rare regional locale lists do not uniquely identify you."
              checked={settings.languageSpoofing}
              onChange={(v) => patch({ languageSpoofing: v })}
            />
            {settings.languageSpoofing && (
              <div className="pb-2">
                <label htmlFor="language-select" className="block text-xs text-[#CBD5E1] mb-1">
                  Spoofed Locale
                </label>
                <select
                  id="language-select"
                  value={settings.language}
                  onChange={(e) => patch({ language: e.target.value })}
                  className="w-full sm:w-80 h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs text-[#E2E8F0]"
                >
                  {LANGUAGE_OPTIONS.map((lang) => (
                    <option key={lang.value} value={lang.value} className="bg-[#12161F]">
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <ToggleRow
              id="toggle-screen"
              label="Screen Resolution Spoofing"
              protects="Reports a common standardized screen width, height, and color depth to prevent display geometry fingerprinting on ultrawide or HiDPI monitors."
              checked={settings.screen.enabled}
              onChange={(v) => patch({ screen: { ...settings.screen, enabled: v } })}
            />
            {settings.screen.enabled && (
              <div className="flex flex-wrap items-end gap-3 pt-1">
                <div>
                  <label htmlFor="screen-preset" className="block text-xs text-[#CBD5E1] mb-1">
                    Resolution Preset
                  </label>
                  <select
                    id="screen-preset"
                    value={`${settings.screen.width}x${settings.screen.height}`}
                    onChange={(e) => {
                      const [w, h] = e.target.value.split('x').map(Number);
                      if (w && h) patch({ screen: { ...settings.screen, width: w, height: h } });
                    }}
                    className="h-9 px-3 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono text-[#E2E8F0]"
                  >
                    {SCREEN_PRESETS.map((p) => (
                      <option key={p.label} value={`${p.width}x${p.height}`} className="bg-[#12161F]">
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <div>
                    <label htmlFor="screen-w" className="block text-xs text-[#CBD5E1] mb-1">
                      Width
                    </label>
                    <input
                      id="screen-w"
                      type="number"
                      min={320}
                      max={7680}
                      value={settings.screen.width}
                      onChange={(e) =>
                        patch({
                          screen: { ...settings.screen, width: Math.max(320, Number(e.target.value) || 1920) },
                        })
                      }
                      className="w-24 h-9 px-2.5 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono tabular-nums text-[#E2E8F0]"
                    />
                  </div>
                  <div>
                    <label htmlFor="screen-h" className="block text-xs text-[#CBD5E1] mb-1">
                      Height
                    </label>
                    <input
                      id="screen-h"
                      type="number"
                      min={240}
                      max={4320}
                      value={settings.screen.height}
                      onChange={(e) =>
                        patch({
                          screen: { ...settings.screen, height: Math.max(240, Number(e.target.value) || 1080) },
                        })
                      }
                      className="w-24 h-9 px-2.5 rounded-md bg-[#0B0E14] border border-[#252C3D] text-xs font-mono tabular-nums text-[#E2E8F0]"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Group 5: Headers, Cookies & Transport */}
          <section className="bg-[#12161F] border border-[#1E2534] rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-[#F8FAFC] mb-2">
              5. Gateway Headers, Cookies &amp; HTTPS Enforcement
            </h3>

            <div className="py-3.5 border-b border-[#1A202E] flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-xl">
                <span className="block text-sm font-medium text-[#F1F5F9]">Referrer Trimming</span>
                <p className="text-xs text-[#8B96A9] leading-relaxed">
                  <span className="text-[#94A3B8] font-medium">What this protects:</span> Prevents destination
                  sites from seeing full page paths or search query strings from the previous page you visited.
                </p>
              </div>
              <div className="flex items-center gap-1" role="group" aria-label="Referrer policy">
                {(
                  [
                    ['none', 'Strip All'],
                    ['origin', 'Origin Only'],
                    ['full', 'Full'],
                  ] as Array<[ReferrerPolicyMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => patch({ referrerTrimming: mode })}
                    className={`h-8 px-2.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                      settings.referrerTrimming === mode
                        ? 'bg-teal-400/15 border-teal-400/50 text-teal-200'
                        : 'bg-[#0B0E14] border-[#252C3D] text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <ToggleRow
              id="toggle-https-only"
              label="HTTPS-Only Gateway Mode"
              protects="Automatically upgrades plain http:// URLs to https:// before connecting through upstream proxies so intermediate relays cannot tamper with page bodies."
              checked={settings.httpsOnly}
              onChange={(v) => patch({ httpsOnly: v })}
            />
            <ToggleRow
              id="toggle-3p-cookies"
              label="Block Third-Party Cookies"
              protects="Restricts the profile's server-side cookie jar to first-party registrable domains, blocking cross-site ad and analytics tracking cookies."
              checked={settings.blockThirdPartyCookies}
              onChange={(v) => patch({ blockThirdPartyCookies: v })}
            />
            <ToggleRow
              id="toggle-dnt"
              label="Send Do Not Track (DNT: 1)"
              protects="Signals privacy preference in both HTTP headers and navigator.doNotTrack to sites that honor DNT."
              checked={settings.sendDnt}
              onChange={(v) => patch({ sendDnt: v })}
            />
            <ToggleRow
              id="toggle-gpc"
              label="Send Global Privacy Control (Sec-GPC: 1)"
              protects="Sends the legally recognized Global Privacy Control signal (Sec-GPC header and navigator.globalPrivacyControl) opting out of data sale/sharing."
              checked={settings.sendGpc}
              onChange={(v) => patch({ sendGpc: v })}
            />

            <div className="pt-3 flex items-center justify-between gap-4">
              <span className="text-xs text-[#8B96A9]">
                Profile cookies are stored in an isolated server-side jar for &quot;{activeProfile.name}&quot;.
              </span>
              <button
                type="button"
                onClick={handleClearCookies}
                className="h-8 px-3 rounded-md bg-[#181D29] border border-[#252C3D] text-xs text-[#E2E8F0] hover:border-rose-400/50 hover:text-rose-200 transition-colors whitespace-nowrap"
              >
                Clear Profile Cookies
              </button>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
};
