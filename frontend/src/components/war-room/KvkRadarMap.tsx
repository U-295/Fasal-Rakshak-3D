"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Layers, Satellite } from "lucide-react";
import type { OutbreakCluster, OutbreakPin } from "@/store/usePlantStore";

interface KvkRadarMapProps {
  pins: OutbreakPin[];
  clusters: OutbreakCluster[];
  forecastHorizon: "now" | "72h";
  flyToTarget: { lat: number; lon: number; zoom?: number; ts: number } | null;
  onSelectCluster?: (clusterId: string) => void;
}

type BaseLayerMode = "dark" | "satellite";

const TILE_LAYERS: Record<
  BaseLayerMode,
  { url: string; attribution: string; className?: string }
> = {
  dark: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    className: "radar-dark-tiles",
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics",
  },
};

export function KvkRadarMap({
  pins,
  clusters,
  forecastHorizon,
  flyToTarget,
  onSelectCluster,
}: KvkRadarMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [baseLayer, setBaseLayer] = useState<BaseLayerMode>("dark");

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.293, 77.539],
      zoom: 11,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const cfg = TILE_LAYERS.dark;
    const initialTiles = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      className: cfg.className,
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileLayerRef.current = initialTiles;
    layerGroupRef.current = group;

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Switch between Radar Dark and Satellite Field View
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const cfg = TILE_LAYERS[baseLayer];
    const nextLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      ...(cfg.className ? { className: cfg.className } : {}),
      maxZoom: 19,
    }).addTo(map);

    nextLayer.bringToBack();
    tileLayerRef.current = nextLayer;
  }, [baseLayer]);

  // Render concentric zones, downwind spore plumes, pulse epicenters, and scan pins
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const clusteredIds = new Set<string>();
    clusters.forEach((c) => c.report_ids.forEach((id) => clusteredIds.add(id)));

    clusters.forEach((cluster) => {
      const popupHtml = `<div style="background:#112A18;color:#F4F6F4;padding:10px 12px;border-radius:12px;border:1px solid rgba(210,243,60,0.45);min-width:220px;font-family:sans-serif;">
        <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#FF5A36;margin-bottom:4px;">
          3.0 KM GEOFENCE · ${cluster.alert_level.replace("_", " ")}
        </div>
        <div style="font-size:13px;font-weight:700;color:#FFFFFF;">${cluster.pathogen}</div>
        <div style="font-size:11px;color:#D2F33C;margin-bottom:6px;">${cluster.scientific_name}</div>
        <div style="font-size:11px;color:#F4F6F4;opacity:0.9;line-height:1.45;">
          <strong>Zone:</strong> ${cluster.taluk}, ${cluster.district}<br/>
          <strong>Farms in Buffer:</strong> ${cluster.farm_count} scans<br/>
          <strong>Wind Vector:</strong> ${cluster.wind_speed_kmh ?? 14.5} km/h → ${cluster.downwind_bearing ?? 65}°<br/>
          <strong>Plume Range:</strong> ${forecastHorizon === "72h" ? "7.5 km (+72h)" : "4.5 km (Live)"}
        </div>
      </div>`;

      // 1. Downwind Spore Dispersion Plume (L.polygon)
      const plumeCoords =
        forecastHorizon === "72h"
          ? cluster.plume_polygon_72h
          : cluster.plume_polygon_now;
      if (plumeCoords && plumeCoords.length >= 3) {
        const plume = L.polygon(plumeCoords, {
          color: "#FF5A36",
          weight: 1.5,
          dashArray: forecastHorizon === "72h" ? "4 4" : undefined,
          fillColor: "#FF5A36",
          fillOpacity: forecastHorizon === "72h" ? 0.2 : 0.16,
        });
        plume.bindPopup(popupHtml, { className: "kvk-dark-popup" });
        plume.addTo(group);
      }

      // 2. Outer Preventive Buffer (3000m radius)
      const outerBuffer = L.circle([cluster.center_lat, cluster.center_lon], {
        radius: 3000,
        color: "#F59E0B",
        weight: 2,
        dashArray: "6 6",
        fillColor: "#F59E0B",
        fillOpacity: 0.08,
      });
      outerBuffer.bindPopup(popupHtml, { className: "kvk-dark-popup" });
      outerBuffer.on("click", () => {
        map.flyTo([cluster.center_lat, cluster.center_lon], 12, { duration: 1.0 });
        onSelectCluster?.(cluster.cluster_id);
      });
      outerBuffer.addTo(group);

      // 3. Inner Quarantine Epicenter (1000m radius)
      const innerEpicenter = L.circle([cluster.center_lat, cluster.center_lon], {
        radius: 1000,
        color: "#FF5A36",
        weight: 2,
        fillColor: "#FF5A36",
        fillOpacity: 0.24,
      });
      innerEpicenter.bindPopup(popupHtml, { className: "kvk-dark-popup" });
      innerEpicenter.on("click", () => {
        map.flyTo([cluster.center_lat, cluster.center_lon], 13, { duration: 1.0 });
        onSelectCluster?.(cluster.cluster_id);
      });
      innerEpicenter.addTo(group);

      // 4. Animated Radar Pulse Pin + Wind-Direction Arrow Badge
      const windSpeed = Math.round(cluster.wind_speed_kmh ?? 15);
      const bearing = cluster.downwind_bearing ?? 65;
      const epicenterIcon = L.divIcon({
        className: "kvk-epicenter-icon",
        html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
          <div style="position:relative;width:18px;height:18px;display:flex;align-items:center;justify-content:center;">
            <span class="kvk-pulse-ring"></span>
            <span style="width:11px;height:11px;border-radius:9999px;background:#FF5A36;border:2px solid #FFFFFF;box-shadow:0 0 12px #FF5A36;"></span>
          </div>
          <div style="margin-top:4px;display:inline-flex;align-items:center;gap:4px;white-space:nowrap;background:rgba(17,42,24,0.92);color:#D2F33C;border:1px solid rgba(210,243,60,0.45);border-radius:9999px;padding:2px 7px;font-size:10px;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,0.45);">
            <span style="display:inline-block;transform:rotate(${bearing}deg);font-size:11px;line-height:1;">↑</span>
            <span>Wind: ${windSpeed} km/h</span>
          </div>
        </div>`,
        iconSize: [110, 42],
        iconAnchor: [55, 9],
      });

      const epicenterMarker = L.marker([cluster.center_lat, cluster.center_lon], {
        icon: epicenterIcon,
      });
      epicenterMarker.bindPopup(popupHtml, { className: "kvk-dark-popup" });
      epicenterMarker.on("click", () => {
        map.flyTo([cluster.center_lat, cluster.center_lon], 13, { duration: 1.0 });
        onSelectCluster?.(cluster.cluster_id);
      });
      epicenterMarker.addTo(group);
    });

    // 5. Individual Anonymized Scan Pins
    pins.forEach((pin) => {
      const inCluster = clusteredIds.has(pin.report_id);
      const pinColor = inCluster
        ? "#FF5A36"
        : pin.severity === "severe"
        ? "#F59E0B"
        : "#D2F33C";

      const icon = L.divIcon({
        className: "kvk-div-icon",
        html: `<div style="position:relative;width:14px;height:14px;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;inset:-4px;border-radius:9999px;background:${pinColor};opacity:0.28;"></span>
          <span style="width:9px;height:9px;border-radius:9999px;background:${pinColor};border:2px solid #0C1F12;box-shadow:0 0 8px ${pinColor};"></span>
        </div>`,
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      });

      const marker = L.marker([pin.lat, pin.lon], { icon });
      marker.bindPopup(
        `<div style="background:#112A18;color:#F4F6F4;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,0.2);min-width:190px;font-family:sans-serif;">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:${pinColor};margin-bottom:3px;">
            ${pin.report_id} · ${pin.severity.toUpperCase()}
          </div>
          <div style="font-size:12px;font-weight:700;color:#FFFFFF;">${pin.pathogen}</div>
          <div style="font-size:11px;color:#F4F6F4;opacity:0.8;margin-top:4px;">
            <strong>Crop:</strong> ${pin.crop}<br/>
            <strong>Taluk:</strong> ${pin.taluk}, ${pin.district}<br/>
            <strong>Anonymized GPS:</strong> ${pin.lat.toFixed(3)}°, ${pin.lon.toFixed(3)}°
          </div>
        </div>`,
        { className: "kvk-dark-popup" }
      );

      marker.on("click", () => {
        map.flyTo([pin.lat, pin.lon], 13, { duration: 0.9 });
      });

      marker.addTo(group);
    });
  }, [pins, clusters, forecastHorizon, onSelectCluster]);

  // Smooth flyTo when triggered from KPI buttons or alert cards
  useEffect(() => {
    if (!flyToTarget || !mapRef.current) return;
    mapRef.current.flyTo(
      [flyToTarget.lat, flyToTarget.lon],
      flyToTarget.zoom ?? 12,
      { duration: 1.1 }
    );
  }, [flyToTarget]);

  return (
    <div className="relative h-[520px] w-full lg:h-full overflow-hidden rounded-[24px] border border-white/12 bg-[#0C1F12] shadow-xl">
      <div ref={containerRef} className="h-[520px] w-full lg:h-full" />

      {/* Top-Right Base Map Layer Switcher (Radar Dark vs. Satellite Field View) */}
      <div className="absolute top-3 right-3 z-[450] flex items-center rounded-full bg-[#112A18]/92 p-1 backdrop-blur-md border border-white/15 shadow-lg">
        <button
          type="button"
          onClick={() => setBaseLayer("dark")}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
            baseLayer === "dark"
              ? "bg-[#D2F33C] text-[#0D2012]"
              : "text-[#F4F6F4]/80 hover:text-white"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Radar Dark</span>
        </button>
        <button
          type="button"
          onClick={() => setBaseLayer("satellite")}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
            baseLayer === "satellite"
              ? "bg-[#D2F33C] text-[#0D2012]"
              : "text-[#F4F6F4]/80 hover:text-white"
          }`}
        >
          <Satellite className="h-3.5 w-3.5" />
          <span>Satellite Field View</span>
        </button>
      </div>

      <style jsx global>{`
        .kvk-dark-popup .leaflet-popup-content-wrapper {
          background: transparent !important;
          box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45) !important;
          padding: 0 !important;
        }
        .kvk-dark-popup .leaflet-popup-content {
          margin: 0 !important;
        }
        .kvk-dark-popup .leaflet-popup-tip {
          background: #112a18 !important;
        }
        @keyframes kvkPulseRing {
          0% {
            transform: scale(0.75);
            opacity: 0.9;
          }
          100% {
            transform: scale(2.6);
            opacity: 0;
          }
        }
        .kvk-pulse-ring {
          position: absolute;
          inset: -2px;
          border-radius: 9999px;
          border: 2px solid #ff5a36;
          animation: kvkPulseRing 1.9s cubic-bezier(0.2, 0.7, 0.3, 1) infinite;
        }
      `}</style>
    </div>
  );
}
