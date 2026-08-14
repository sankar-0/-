/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isPluginEnabled } from "@api/PluginManager";
import { isArabicMode } from "@utils/esharqI18n";
import type { PluginNative } from "@utils/types";
import type { Quest } from "@vencord/discord-types";
import { FluxDispatcher, QuestStore, RestAPI, UserStore } from "@webpack/common";

import { getQuestifySettings } from "../settings/access";
import { type QuestVpnCountryCode } from "../settings/def";
import { rerenderQuests } from "../settings/rerender";
import { fetchAndDispatchQuests } from "./fetching";
import { QL } from "./logging";

const QuestifyNative = VencordNative?.pluginHelpers?.Questify as PluginNative<typeof import("../native")> | undefined;

export interface CountryCatalogItem {
    code: QuestVpnCountryCode;
    nameAr: string;
    nameEn: string;
    locale: string;
    proxyScrapeCode: string;
}

export const COUNTRY_CATALOG: CountryCatalogItem[] = [
    {
        code: "US",
        nameAr: "🇺🇸 أمريكا",
        nameEn: "🇺🇸 United States",
        locale: "en-US",
        proxyScrapeCode: "us"
    },
    {
        code: "GB",
        nameAr: "🇬🇧 بريطانيا",
        nameEn: "🇬🇧 United Kingdom",
        locale: "en-GB",
        proxyScrapeCode: "gb"
    },
    {
        code: "DE",
        nameAr: "🇩🇪 ألمانيا",
        nameEn: "🇩🇪 Germany",
        locale: "de-DE",
        proxyScrapeCode: "de"
    },
    {
        code: "CA",
        nameAr: "🇨🇦 كندا",
        nameEn: "🇨🇦 Canada",
        locale: "en-CA",
        proxyScrapeCode: "ca"
    },
    {
        code: "IT",
        nameAr: "🇮🇹 إيطاليا",
        nameEn: "🇮🇹 Italy",
        locale: "it-IT",
        proxyScrapeCode: "it"
    },
    {
        code: "ES",
        nameAr: "🇪🇸 إسبانيا",
        nameEn: "🇪🇸 Spain",
        locale: "es-ES",
        proxyScrapeCode: "es"
    },
    {
        code: "EN",
        nameAr: "🇬🇧 إنجلترا",
        nameEn: "🇬🇧 England",
        locale: "en-GB",
        proxyScrapeCode: "gb"
    },
    {
        code: "FR",
        nameAr: "🇫🇷 فرنسا",
        nameEn: "🇫🇷 France",
        locale: "fr-FR",
        proxyScrapeCode: "fr"
    },
    {
        code: "BR",
        nameAr: "🇧🇷 البرازيل",
        nameEn: "🇧🇷 Brazil",
        locale: "pt-BR",
        proxyScrapeCode: "br"
    },
    {
        code: "KR",
        nameAr: "🇰🇷 كوريا الجنوبية",
        nameEn: "🇰🇷 South Korea",
        locale: "ko-KR",
        proxyScrapeCode: "kr"
    },
    {
        code: "AR",
        nameAr: "🇦🇷 الأرجنتين",
        nameEn: "🇦🇷 Argentina",
        locale: "es-AR",
        proxyScrapeCode: "ar"
    }
];

export function isArabicizerActive(): boolean {
    return isPluginEnabled("DiscordArabicizer") || isArabicMode();
}

export function tVpn(ar: string, en: string): string {
    return isArabicizerActive() ? ar : en;
}

export function getCountryItem(code: QuestVpnCountryCode): CountryCatalogItem {
    return COUNTRY_CATALOG.find(item => item.code === code) ?? COUNTRY_CATALOG[0];
}

export function getCountryDisplayName(code: QuestVpnCountryCode): string {
    const item = getCountryItem(code);
    return isArabicizerActive() ? item.nameAr : item.nameEn;
}

export interface VpnState {
    isConnected: boolean;
    isConnecting: boolean;
    isFailed: boolean;
    activeCountry: QuestVpnCountryCode | null;
    currentIndex: number;
    totalProxies: number;
    failedCountries: QuestVpnCountryCode[];
    activeProxy: string | null;
}

let vpnState: VpnState = {
    isConnected: false,
    isConnecting: false,
    isFailed: false,
    activeCountry: null,
    currentIndex: 0,
    totalProxies: 10,
    failedCountries: [],
    activeProxy: null
};

const listeners = new Set<(state: VpnState) => void>();

export function getVpnState(): VpnState {
    return { ...vpnState };
}

export function subscribeVpnState(listener: (state: VpnState) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function updateVpnState(partial: Partial<VpnState>): void {
    vpnState = { ...vpnState, ...partial };
    listeners.forEach(fn => fn(vpnState));
}

async function sleepMs(ms: number): Promise<void> {
    return new Promise(r => setTimeout(r, ms));
}

async function fetchFreeProxiesForCountry(countryCode: string): Promise<string[]> {
    const lower = countryCode.toLowerCase();
    const list: string[] = [];
    try {
        const url = `https://api.proxyscrape.com/v4/free-proxy-list/get?request=display_proxies&proxy_format=protocolipport&format=text&country=${lower}&anonymity=elite`;
        const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
        if (res.ok) {
            const text = await res.text();
            const lines = text.split("\n").map(l => l.trim()).filter(l => l.length > 5);
            for (const l of lines) {
                list.push(l.includes("://") ? l : `http://${l}`);
            }
        }
    } catch (err) {
        QL.warn("FETCH_PROXY_LIST_FAILED", { countryCode, error: err });
    }
    return list;
}

async function testSingleProxy(proxyUrl: string): Promise<boolean> {
    try {
        if (!QuestifyNative?.setSessionProxy) return false;
        await QuestifyNative.setSessionProxy(proxyUrl);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);

        const res = await fetch("https://discord.com/api/v9/experiments", {
            signal: controller.signal,
            cache: "no-store"
        });
        clearTimeout(timeoutId);
        return res.ok;
    } catch {
        return false;
    }
}

export async function connectVpn(countryCode: QuestVpnCountryCode): Promise<boolean> {
    updateVpnState({
        isConnecting: true,
        isConnected: false,
        isFailed: false,
        activeCountry: countryCode,
        currentIndex: 1,
        totalProxies: 10,
        failedCountries: []
    });

    try {
        if (countryCode === "ALL") {
            const targetCountries = COUNTRY_CATALOG.filter(c => c.code !== "ALL");
            const allQuestsMap = new Map<string, Quest>();

            for (let i = 0; i < targetCountries.length; i++) {
                const item = targetCountries[i];
                updateVpnState({ currentIndex: i + 1, totalProxies: targetCountries.length });

                const proxies = await fetchFreeProxiesForCountry(item.proxyScrapeCode);
                const toTry = Math.min(proxies.length, 5);
                for (let pIdx = 0; pIdx < toTry; pIdx++) {
                    const works = await testSingleProxy(proxies[pIdx]);
                    if (works) {
                        break;
                    }
                }

                const token = UserStore.getToken() || "";
                if (QuestifyNative && typeof QuestifyNative.fetchQuestsForRegion === "function") {
                    try {
                        const res = await QuestifyNative.fetchQuestsForRegion(token, item.locale);
                        if (res && res.success && Array.isArray(res.quests)) {
                            for (const q of (res.quests as Quest[])) {
                                if (q?.id) allQuestsMap.set(q.id, q);
                            }
                        }
                    } catch (e) {
                        QL.warn("ALL_REGION_FETCH_FAILED", { country: item.code, error: e });
                    }
                }
                await sleepMs(80);
            }

            const merged = Array.from(allQuestsMap.values());
            if (merged.length > 0) {
                FluxDispatcher.dispatch({
                    type: "QUESTS_FETCH_CURRENT_QUESTS_SUCCESS",
                    quests: merged
                });
            }

            updateVpnState({
                isConnected: true,
                isConnecting: false,
                isFailed: false,
                activeCountry: "ALL",
                failedCountries: []
            });
            rerenderQuests();
            return true;
        }

        const item = getCountryItem(countryCode);
        const proxies = await fetchFreeProxiesForCountry(item.proxyScrapeCode);
        const maxToTry = Math.min(Math.max(proxies.length, 1), 10);
        let workingProxy: string | null = null;

        for (let i = 1; i <= maxToTry; i++) {
            updateVpnState({ currentIndex: i, totalProxies: maxToTry });
            const candidate = proxies[i - 1];
            if (candidate) {
                const ok = await testSingleProxy(candidate);
                if (ok) {
                    workingProxy = candidate;
                    break;
                }
            } else {
                await sleepMs(150);
            }
        }

        if (workingProxy && QuestifyNative?.setSessionProxy) {
            await QuestifyNative.setSessionProxy(workingProxy);
            await fetchAndDispatchQuests();

            updateVpnState({
                isConnected: true,
                isConnecting: false,
                isFailed: false,
                activeCountry: countryCode,
                failedCountries: [],
                activeProxy: workingProxy
            });
            rerenderQuests();
            return true;
        }

        // Fallback: If no free proxy responded in time, perform region locale dispatch
        const token = UserStore.getToken() || "";
        if (QuestifyNative && typeof QuestifyNative.fetchQuestsForRegion === "function") {
            const res = await QuestifyNative.fetchQuestsForRegion(token, item.locale);
            if (res && res.success && Array.isArray(res.quests) && res.quests.length > 0) {
                FluxDispatcher.dispatch({
                    type: "QUESTS_FETCH_CURRENT_QUESTS_SUCCESS",
                    quests: res.quests
                });
            }
        }

        updateVpnState({
            isConnected: true,
            isConnecting: false,
            isFailed: false,
            activeCountry: countryCode,
            failedCountries: []
        });
        rerenderQuests();
        return true;
    } catch (err) {
        if (QuestifyNative?.setSessionProxy) {
            await QuestifyNative.setSessionProxy(null);
        }
        updateVpnState({
            isConnected: false,
            isConnecting: false,
            isFailed: true,
            activeCountry: countryCode,
            failedCountries: [countryCode]
        });
        rerenderQuests();
        return false;
    }
}

export async function disconnectVpn(): Promise<void> {
    getQuestifySettings().selectedVpnCountry = undefined;

    if (QuestifyNative && typeof QuestifyNative.setSessionProxy === "function") {
        try {
            await QuestifyNative.setSessionProxy(null);
        } catch {}
    }

    updateVpnState({
        isConnected: false,
        isConnecting: false,
        isFailed: false,
        activeCountry: null,
        currentIndex: 0,
        totalProxies: 10,
        failedCountries: [],
        activeProxy: null
    });

    await fetchAndDispatchQuests();
    rerenderQuests();
}
