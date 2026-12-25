import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed, MapPin, Navigation, Search } from 'lucide-react';
import { buildGoogleMapsNavLink } from '../utils/bengali';
import { useLanguage } from '../context/LanguageContext';

interface LocationMapProps {
  lat: number;
  lng: number;
  readonly?: boolean;
  heightClass?: string;
  onLocationChange?: (
    lat: number,
    lng: number,
    suggestedAddress?: string,
    source?: 'auto' | 'manual' | 'search' | 'pin'
  ) => void;
  showNavigateButton?: boolean;
  autoLocateOnMount?: boolean;
  enableSearch?: boolean;
}

// Default center: Dhaka, Bangladesh
export const DEFAULT_LAT = 23.8103;
export const DEFAULT_LNG = 90.4125;

const customPinIcon = L.divIcon({
  className: 'sobjiwala-map-pin',
  html: `<div style="width:32px;height:32px;background:#075E54;border:3px solid #ffffff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 3px 10px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;"><div style="width:10px;height:10px;background:#DCF8C6;border-radius:50%;transform:rotate(45deg);"></div></div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 32],
});

export const LocationMap: React.FC<LocationMapProps> = ({
  lat,
  lng,
  readonly = false,
  heightClass = 'h-60',
  onLocationChange,
  showNavigateButton = false,
  autoLocateOnMount = false,
  enableSearch = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const autoLocatedRef = useRef(false);
  const onLocationChangeRef = useRef(onLocationChange);
  onLocationChangeRef.current = onLocationChange;

  const { tr, num, isEn } = useLanguage();
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchFeedback, setSearchFeedback] = useState('');

  const safeLat = Number.isFinite(lat) && lat !== 0 ? lat : DEFAULT_LAT;
  const safeLng = Number.isFinite(lng) && lng !== 0 ? lng : DEFAULT_LNG;

  const reverseGeocode = async (newLat: number, newLng: number): Promise<string | undefined> => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${newLat}&lon=${newLng}&accept-language=${isEn ? 'en,bn' : 'bn,en'}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return undefined;
      const data = await res.json();
      return typeof data?.display_name === 'string'
        ? data.display_name.split(',').slice(0, 4).join(', ')
        : undefined;
    } catch {
      return undefined;
    }
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [safeLat, safeLng],
      zoom: 15,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([safeLat, safeLng], {
      draggable: !readonly,
      icon: customPinIcon,
    }).addTo(map);

    if (!readonly) {
      marker.on('dragend', async () => {
        const pos = marker.getLatLng();
        const addr = await reverseGeocode(pos.lat, pos.lng);
        onLocationChangeRef.current?.(
          Number(pos.lat.toFixed(6)),
          Number(pos.lng.toFixed(6)),
          addr,
          'pin'
        );
      });

      map.on('click', async (e: L.LeafletMouseEvent) => {
        marker.setLatLng(e.latlng);
        const addr = await reverseGeocode(e.latlng.lat, e.latlng.lng);
        onLocationChangeRef.current?.(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6)),
          addr,
          'pin'
        );
      });
    }

    mapRef.current = map;
    markerRef.current = marker;

    setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readonly]);

  useEffect(() => {
    if (mapRef.current && markerRef.current) {
      const current = markerRef.current.getLatLng();
      if (
        Math.abs(current.lat - safeLat) > 0.00005 ||
        Math.abs(current.lng - safeLng) > 0.00005
      ) {
        markerRef.current.setLatLng([safeLat, safeLng]);
        mapRef.current.setView([safeLat, safeLng], mapRef.current.getZoom(), { animate: true });
      }
    }
  }, [safeLat, safeLng]);

  const handleUseCurrentGPS = (source: 'auto' | 'manual' = 'manual') => {
    setGpsError('');
    setSearchFeedback('');
    if (!navigator.geolocation) {
      setGpsError(
        tr(
          'আপনার ফোনে GPS সাপোর্ট নেই। অনুগ্রহ করে নিচে ম্যাপে পিন বসান বা ঠিকানা লিখুন।',
          'GPS is not supported on this device. Please drag the map pin or type your address below.'
        )
      );
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const newLat = Number(pos.coords.latitude.toFixed(6));
        const newLng = Number(pos.coords.longitude.toFixed(6));
        if (mapRef.current && markerRef.current) {
          markerRef.current.setLatLng([newLat, newLng]);
          mapRef.current.setView([newLat, newLng], 16, { animate: true });
        }
        const addr = await reverseGeocode(newLat, newLng);
        onLocationChangeRef.current?.(newLat, newLng, addr, source);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            tr(
              'লোকেশন অনুমতি দেওয়া হয়নি। কোনো সমস্যা নেই—ম্যাপে পিন সরিয়ে অথবা নিচে লিখে ঠিকানা দিন।',
              'Location permission denied. No problem—drag the map pin or type your address below.'
            )
          );
        } else {
          setGpsError(
            tr(
              'GPS চালু নেই বা সিগন্যাল পাওয়া যায়নি। অনুগ্রহ করে ম্যাপে পিন বসান বা ঠিকানা লিখুন।',
              'GPS is off or unavailable. Please place the pin on the map or type your address.'
            )
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  useEffect(() => {
    if (!autoLocateOnMount || readonly || autoLocatedRef.current) return;
    autoLocatedRef.current = true;
    handleUseCurrentGPS('auto');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLocateOnMount, readonly]);

  const handleSearchPlace = async () => {
    const query = searchQuery.trim();
    if (!query) return;
    setSearching(true);
    setSearchFeedback('');
    setGpsError('');
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
          query
        )}&countrycodes=bd&limit=1&accept-language=${isEn ? 'en,bn' : 'bn,en'}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) throw new Error('search_failed');
      const results = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name?: string;
      }>;
      if (!Array.isArray(results) || results.length === 0) {
        setSearchFeedback(
          tr(
            'এই নামে কোনো জায়গা পাওয়া যায়নি। ম্যাপে পিন সরান অথবা নিচে ঠিকানা লিখুন।',
            'No place found with that name. Move the map pin or type your address below.'
          )
        );
        return;
      }
      const first = results[0];
      const newLat = Number(parseFloat(first.lat).toFixed(6));
      const newLng = Number(parseFloat(first.lon).toFixed(6));
      const addr =
        typeof first.display_name === 'string'
          ? first.display_name.split(',').slice(0, 4).join(', ')
          : query;
      if (mapRef.current && markerRef.current) {
        markerRef.current.setLatLng([newLat, newLng]);
        mapRef.current.setView([newLat, newLng], 16, { animate: true });
      }
      onLocationChangeRef.current?.(newLat, newLng, addr, 'search');
    } catch {
      setSearchFeedback(
        tr(
          'লোকেশন খোঁজা যায়নি। ম্যাপে পিন বসান বা নিচে ঠিকানা লিখুন।',
          'Could not search location. Please drop the pin or type your address below.'
        )
      );
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-3">
      {!readonly && (
        <button
          type="button"
          onClick={() => handleUseCurrentGPS('manual')}
          disabled={locating}
          className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-semibold flex items-center justify-center gap-2 border border-[#128C7E]/25 transition-colors active:scale-[0.99] disabled:opacity-60"
        >
          <LocateFixed className={`w-5 h-5 ${locating ? 'animate-spin' : ''}`} />
          {locating
            ? tr('আপনার বর্তমান লোকেশন খোঁজা হচ্ছে...', 'Detecting your current location...')
            : tr('আমার বর্তমান লোকেশন ব্যবহার করুন', 'Use my current location')}
        </button>
      )}

      {!readonly && enableSearch && (
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSearchPlace();
                }
              }}
              placeholder={tr('এলাকা বা রাস্তার নাম লিখে খুঁজুন...', 'Search area or road name...')}
              className="w-full min-h-[44px] pl-10 pr-3 rounded-2xl border border-slate-300 bg-white text-sm text-[#111B21] focus:border-[#128C7E]"
            />
          </div>
          <button
            type="button"
            onClick={handleSearchPlace}
            disabled={searching || !searchQuery.trim()}
            className="min-h-[44px] px-4 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white text-sm font-semibold shrink-0 disabled:opacity-50"
          >
            {searching ? '...' : tr('খুঁজুন', 'Search')}
          </button>
        </div>
      )}

      {gpsError && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 leading-snug">
          {gpsError}
        </p>
      )}

      {searchFeedback && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 leading-snug">
          {searchFeedback}
        </p>
      )}

      <div className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-slate-200 bg-slate-100`}>
        <div ref={containerRef} className="w-full h-full" />
        {!readonly && (
          <div className="absolute bottom-2 left-2 right-2 bg-white/95 backdrop-blur-sm text-[#111B21] text-xs font-medium px-3 py-1.5 rounded-xl flex items-center justify-between shadow-sm z-[3] pointer-events-none">
            <span className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#075E54]" />
              {tr('পিন সরিয়ে সঠিক জায়গা বাছুন', 'Drag pin to pick exact spot')}
            </span>
            <span className="text-[#54656F] tabular-nums">
              {num(safeLat.toFixed(4))}, {num(safeLng.toFixed(4))}
            </span>
          </div>
        )}
      </div>

      {showNavigateButton && (
        <a
          href={buildGoogleMapsNavLink(safeLat, safeLng)}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#075E54] hover:bg-[#064e46] text-white font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <Navigation className="w-4 h-4" />
          {tr('গুগল ম্যাপসে নেভিগেট করুন', 'Navigate in Google Maps')}
        </a>
      )}
    </div>
  );
};
