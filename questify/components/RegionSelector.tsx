/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { HeaderBarButton } from "@api/HeaderBar";
import { ModalCloseButton, ModalContent, ModalHeader, ModalRoot, openModal } from "@utils/esharqModals";
import { useEffect, useState } from "@webpack/common";
import type { JSX } from "react";

import { getQuestifySettings, useQuestifySettings } from "../settings/access";
import { type QuestVpnCountryCode } from "../settings/def";
import { connectVpn, COUNTRY_CATALOG, disconnectVpn, getCountryDisplayName, getVpnState, isArabicizerActive, subscribeVpnState, tVpn } from "../utils/vpnManager";
import { SettingsSelect } from "./shared";

export function OrbsIcon(props: { size?: number; className?: string; }): JSX.Element {
    const size = props.size ?? 14;
    return (
        <svg viewBox="0 0 32 32" width={size} height={size} fill="none" className={props.className} style={{ display: "block" }}>
            <path
                fill="currentColor"
                d="M11.5 4h9l5.5 5.5v9l-5.5 5.5h-9L5.5 18.5v-9L11.5 4z"
            />
            <path
                fill="var(--background-primary, #18191c)"
                d="M16 6.5L23.5 14L16 21.5L8.5 14L16 6.5z"
            />
            <path
                fill="currentColor"
                d="M16 9c0 2.76-2.24 5-5 5 2.76 0 5 2.24 5 5 0-2.76 2.24-5 5-5-2.76 0-5-2.24-5-5z"
            />
        </svg>
    );
}

export function openVpnRegionModal() {
    openModal(props => <VpnRegionModal {...props} />);
}

function VpnRegionModal(props: any): JSX.Element {
    const [vpnState, setVpnState] = useState(getVpnState());
    const settings = useQuestifySettings(["selectedVpnCountry", "enableCountryVpn"]);
    const currentCountry = settings.selectedVpnCountry || "";

    useEffect(() => {
        return subscribeVpnState(setVpnState);
    }, []);

    return (
        <ModalRoot {...props} size="small">
            <ModalHeader separator={false} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 700, fontSize: 16, color: "#ffffff" }}>
                    {tVpn("🌐 اختيار دولة الـ VPN للمهام", "🌐 Select Quest VPN Country")}
                </span>
                <ModalCloseButton onClick={props.onClose} />
            </ModalHeader>
            <ModalContent style={{ padding: "12px 20px 24px" }}>
                <div style={{ marginBottom: 14, fontSize: 13, color: "var(--text-normal, #dcddde)", lineHeight: "1.4" }}>
                    {tVpn("اختر الدولة المطلوبة لتوجيه طلبات استكشاف المهام عبر بروكسي تلك الدولة إظهار المهام المقيدة جغرافياً:", "Select target country to route quest discovery requests through proxy:")}
                </div>

                <div style={{ marginBottom: 18 }}>
                    <SettingsSelect
                        options={[
                            {
                                id: "NONE",
                                label: tVpn("🌐 بدون بروكسي (المنطقة المحلية)", "🌐 Direct (Local Region)"),
                                value: "NONE"
                            },
                            ...COUNTRY_CATALOG.map(c => ({
                                id: c.code,
                                label: isArabicizerActive() ? c.nameAr : c.nameEn,
                                value: c.code
                            }))
                        ]}
                        value={currentCountry || "NONE"}
                        selectionMode="single"
                        onSelectionChange={val => {
                            const code = (Array.isArray(val) ? val[0] : val) as string;
                            if (!code || code === "NONE") {
                                getQuestifySettings().selectedVpnCountry = undefined;
                                disconnectVpn();
                            } else {
                                const cCode = code as QuestVpnCountryCode;
                                getQuestifySettings().enableCountryVpn = true;
                                getQuestifySettings().selectedVpnCountry = cCode;
                                connectVpn(cCode);
                            }
                        }}
                    />
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                        {vpnState.isConnected && vpnState.activeCountry ? (
                            <span style={{ color: "#23a55a" }}>
                                ✓ {tVpn(`متصل: ${getCountryDisplayName(vpnState.activeCountry)}`, `Connected: ${getCountryDisplayName(vpnState.activeCountry)}`)}
                            </span>
                        ) : vpnState.isConnecting ? (
                            <span style={{ color: "#5865f2" }}>
                                {tVpn(`جاري التجربة (${vpnState.currentIndex}/10)...`, `Testing proxy (${vpnState.currentIndex}/10)...`)}
                            </span>
                        ) : (
                            <span style={{ color: "var(--text-muted)" }}>
                                {tVpn("جاهز للاتصال", "Ready to connect")}
                            </span>
                        )}
                    </span>

                    {vpnState.isConnected && (
                        <button
                            type="button"
                            onClick={() => {
                                getQuestifySettings().selectedVpnCountry = undefined;
                                disconnectVpn();
                            }}
                            style={{
                                background: "rgba(242, 63, 67, 0.15)",
                                color: "#f23f43",
                                border: "none",
                                borderRadius: 6,
                                padding: "6px 12px",
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: "pointer"
                            }}
                        >
                            {tVpn("إيقاف الاتصال", "Disconnect")}
                        </button>
                    )}
                </div>
            </ModalContent>
        </ModalRoot>
    );
}

export function HeaderBarRegionButton(): JSX.Element {
    const [vpnState, setVpnState] = useState(getVpnState());
    const settings = useQuestifySettings(["selectedVpnCountry", "enableCountryVpn"]);
    const activeLabel = vpnState.isConnected && vpnState.activeCountry
        ? getCountryDisplayName(vpnState.activeCountry)
        : tVpn("اختيار دولة الـ VPN للمهام", "Quest VPN Region");

    useEffect(() => {
        return subscribeVpnState(setVpnState);
    }, []);

    return (
        <HeaderBarButton
            icon={OrbsIcon}
            iconSize={14}
            tooltip={
                vpnState.isConnecting
                    ? tVpn(`جاري تجربة البروكسي (${vpnState.currentIndex}/10)...`, `Testing proxy (${vpnState.currentIndex}/10)...`)
                    : vpnState.isConnected && vpnState.activeCountry
                        ? tVpn(`متصل: ${activeLabel}`, `Connected: ${activeLabel}`)
                        : tVpn("اختر دولة الـ VPN للمهام", "Select Quest VPN Country")
            }
            onClick={() => openVpnRegionModal()}
            onContextMenu={() => openVpnRegionModal()}
        />
    );
}

export function QuestsPageRegionSelector(): JSX.Element {
    const [vpnState, setVpnState] = useState(getVpnState());
    const settings = useQuestifySettings(["selectedVpnCountry", "enableCountryVpn"]);
    const currentCountry = settings.selectedVpnCountry || "";

    useEffect(() => {
        return subscribeVpnState(setVpnState);
    }, []);

    function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
        const val = e.target.value;
        if (!val || val === "NONE") {
            getQuestifySettings().selectedVpnCountry = undefined;
            disconnectVpn();
        } else {
            const code = val as QuestVpnCountryCode;
            getQuestifySettings().enableCountryVpn = true;
            getQuestifySettings().selectedVpnCountry = code;
            connectVpn(code);
        }
    }

    return (
        <div style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            marginInlineEnd: 10,
            verticalAlign: "middle"
        }}>
            <select
                value={currentCountry || "NONE"}
                onChange={handleChange}
                style={{
                    background: "var(--background-secondary)",
                    color: "var(--text-normal)",
                    border: "1px solid var(--profile-gradient-overlay-color, rgba(255, 255, 255, 0.1))",
                    borderRadius: 8,
                    padding: "6px 12px",
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: "pointer",
                    outline: "none",
                    fontFamily: "inherit"
                }}
            >
                <option value="NONE" style={{ background: "var(--background-secondary)", color: "var(--text-normal)" }}>
                    {tVpn("🌐 اختر الدولة (المنطقة)", "🌐 Select Region")}
                </option>
                {COUNTRY_CATALOG.map(c => (
                    <option
                        key={c.code}
                        value={c.code}
                        style={{ background: "var(--background-secondary)", color: "var(--text-normal)" }}
                    >
                        {isArabicizerActive() ? c.nameAr : c.nameEn}
                    </option>
                ))}
            </select>

            {vpnState.isConnecting && (
                <span style={{ fontSize: 12, color: "#5865f2", fontWeight: 600 }}>
                    {tVpn(`(${vpnState.currentIndex}/10)...`, `(${vpnState.currentIndex}/10)...`)}
                </span>
            )}

            {vpnState.isConnected && vpnState.activeCountry && (
                <button
                    type="button"
                    onClick={() => {
                        getQuestifySettings().selectedVpnCountry = undefined;
                        disconnectVpn();
                    }}
                    style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        background: "rgba(35, 165, 90, 0.2)",
                        color: "#23a55a",
                        border: "none",
                        borderRadius: 6,
                        padding: "4px 8px",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer"
                    }}
                    title={tVpn("إلغاء التحديد وإيقاف البروكسي", "Disconnect proxy")}
                >
                    ✓ {getCountryDisplayName(vpnState.activeCountry)}
                </button>
            )}
        </div>
    );
}
