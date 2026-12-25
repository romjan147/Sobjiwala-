import React, { useState } from 'react';
import { MARKET_MAP, type MarketKey } from '../types';
import { MARKET_BANNER_IMAGES } from '../data/seedProducts';

interface VegVisualProps {
  imageUrl?: string;
  iconKey?: string;
  name: string;
  className?: string;
  grayscale?: boolean;
}

const VEG_PALETTES: Record<string, { bg: string; accent: string; secondary: string }> = {
  potato: { bg: '#F7EFE2', accent: '#B88746', secondary: '#8C6239' },
  onion: { bg: '#F7EAF0', accent: '#A63A69', secondary: '#752046' },
  tomato: { bg: '#FCEBE8', accent: '#DC3522', secondary: '#2E7D32' },
  brinjal: { bg: '#F2EBF7', accent: '#6B2D8B', secondary: '#388E3C' },
  spinach: { bg: '#E6F4EA', accent: '#1E7E34', secondary: '#145A24' },
  garlic: { bg: '#F5F3EE', accent: '#D8CDB8', secondary: '#A5957D' },
  ginger: { bg: '#F7EFE4', accent: '#C49A52', secondary: '#8B6B38' },
  okra: { bg: '#E8F5E9', accent: '#3D8B40', secondary: '#215E24' },
  potol: { bg: '#ECF5E8', accent: '#5D9B42', secondary: '#2E6622' },
  kochu: { bg: '#F2ECE4', accent: '#8E735B', secondary: '#5D4837' },
  lau: { bg: '#EEF7EA', accent: '#68B058', secondary: '#3A7D32' },
  kumra: { bg: '#FDF1E3', accent: '#E07A20', secondary: '#3F7D2F' },
  red_spinach: { bg: '#FBE8ED', accent: '#B82652', secondary: '#2F7D3E' },
  green_chili: { bg: '#E7F5EA', accent: '#1F9A3D', secondary: '#155D26' },
  lemon: { bg: '#FBF8DE', accent: '#E0BE1A', secondary: '#3F8E35' },
  coriander: { bg: '#E8F6EC', accent: '#288C4A', secondary: '#1A5D31' },
  carrot: { bg: '#FDEEE4', accent: '#EC6A1E', secondary: '#2F8A3A' },
  cauliflower: { bg: '#F2F6EE', accent: '#E8E3D3', secondary: '#4A8E3F' },
  cabbage: { bg: '#EAF5EA', accent: '#75B86E', secondary: '#3E7A38' },
  cucumber: { bg: '#EAF5EC', accent: '#358C48', secondary: '#1E5E2D' },
  // Fish
  'fish:rohu': { bg: '#E6F4FC', accent: '#0B5D8F', secondary: '#60A5FA' },
  'fish:katla': { bg: '#E6F4FC', accent: '#0B5D8F', secondary: '#38BDF8' },
  'fish:hilsa': { bg: '#E0F2FE', accent: '#0369A1', secondary: '#94A3B8' },
  'fish:tilapia': { bg: '#EBF5FB', accent: '#1F618D', secondary: '#5DADE2' },
  'fish:pangas': { bg: '#EBF3F9', accent: '#2874A6', secondary: '#7FB3D5' },
  'fish:shrimp': { bg: '#FFF0EC', accent: '#D9534F', secondary: '#F5A623' },
  // Meat
  'meat:beef': { bg: '#FDECEC', accent: '#9B2226', secondary: '#7F1D1D' },
  'meat:mutton': { bg: '#FCEAEA', accent: '#881337', secondary: '#9F1239' },
  'meat:chicken': { bg: '#FEF3EC', accent: '#C2410C', secondary: '#EA580C' },
  'meat:sonali': { bg: '#FEF5E7', accent: '#B45309', secondary: '#D97706' },
  'meat:duck': { bg: '#F9ECEC', accent: '#7C2D12', secondary: '#B91C1C' },
  // Fruit
  'fruit:mango': { bg: '#FEF9E7', accent: '#F59E0B', secondary: '#16A34A' },
  'fruit:banana': { bg: '#FEFCE8', accent: '#EAB308', secondary: '#A16207' },
  'fruit:apple': { bg: '#FEECEC', accent: '#DC2626', secondary: '#15803D' },
  'fruit:orange': { bg: '#FFF3E6', accent: '#EA580C', secondary: '#16A34A' },
  'fruit:guava': { bg: '#EEF8EC', accent: '#4D9F3E', secondary: '#F472B6' },
  'fruit:coconut': { bg: '#EFF7ED', accent: '#3F8E35', secondary: '#8C6239' },
  // Ready to Cook
  'rtc:potato': { bg: '#FEF9E7', accent: '#CA8A04', secondary: '#0F766E' },
  'rtc:onion': { bg: '#F7EAF0', accent: '#9D174D', secondary: '#0F766E' },
  'rtc:veg': { bg: '#E6FFFA', accent: '#0F766E', secondary: '#16A34A' },
  'rtc:spice': { bg: '#F5F3EE', accent: '#92400E', secondary: '#0F766E' },
  'rtc:fish': { bg: '#E0F2FE', accent: '#0369A1', secondary: '#0F766E' },
  'rtc:shrimp': { bg: '#FFF0EC', accent: '#C2410C', secondary: '#0F766E' },
  'rtc:meat': { bg: '#FDECEC', accent: '#9B2226', secondary: '#0F766E' },
};

function VegArtwork({ iconKey }: { iconKey: string }) {
  switch (iconKey) {
    case 'garlic':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <path d="M40 12c2 8 3 12 10 18 10 8 15 16 14 26-1 10-10 14-24 14S17 66 16 56c-1-10 4-18 14-26 7-6 8-10 10-18z" fill="#FDFBF7" stroke="#C7BAA5" strokeWidth="2.5" />
          <path d="M40 24c-6 12-11 26-8 44M40 24c6 12 11 26 8 44M40 20v49" stroke="#C7BAA5" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M31 68h18" stroke="#9C8970" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'ginger':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <path d="M18 52c-2-10 8-16 17-14 4-9 14-14 22-8 7 5 5 14-1 18 6 4 9 12 3 18-6 6-18 4-24-2-7 5-15 0-17-12z" fill="#CFA15A" stroke="#8C6430" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M30 45c2 3 6 4 9 2M44 36c3 2 6 2 8 0M42 54c4 2 7 2 10-1" stroke="#8C6430" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'okra':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <g transform="rotate(-28 40 40)">
            <path d="M26 16c6-4 14 20 14 38 0 12-4 16-7 16s-7-4-7-16c0-18-6-34 0-38z" fill="#46A049" stroke="#245B26" strokeWidth="2.2" />
            <path d="M33 18v48" stroke="#76C479" strokeWidth="2" strokeLinecap="round" />
            <path d="M33 12v6" stroke="#245B26" strokeWidth="3" strokeLinecap="round" />
          </g>
          <g transform="rotate(14 44 42)">
            <path d="M40 16c6-4 14 20 14 38 0 12-4 16-7 16s-7-4-7-16c0-18-6-34 0-38z" fill="#3B8E3E" stroke="#1E4D20" strokeWidth="2.2" />
            <path d="M47 18v48" stroke="#6AB86D" strokeWidth="2" strokeLinecap="round" />
            <path d="M47 12v6" stroke="#1E4D20" strokeWidth="3" strokeLinecap="round" />
          </g>
        </svg>
      );
    case 'potol':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <g transform="rotate(-18 35 42)">
            <ellipse cx="34" cy="42" rx="12" ry="24" fill="#599B3E" stroke="#2D5E1E" strokeWidth="2.2" />
            <path d="M29 22v40M34 19v46M39 22v40" stroke="#96C97E" strokeWidth="2" strokeLinecap="round" />
          </g>
          <g transform="rotate(24 50 40)">
            <ellipse cx="48" cy="42" rx="11" ry="22" fill="#4B8B33" stroke="#254E17" strokeWidth="2.2" />
            <path d="M44 23v38M48 21v42M52 23v38" stroke="#89BF71" strokeWidth="2" strokeLinecap="round" />
          </g>
        </svg>
      );
    case 'kochu':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <ellipse cx="30" cy="45" rx="12" ry="18" fill="#9E7E5F" stroke="#5E4631" strokeWidth="2.2" transform="rotate(-15 30 45)" />
          <ellipse cx="50" cy="46" rx="13" ry="17" fill="#8C6E52" stroke="#523C28" strokeWidth="2.2" transform="rotate(12 50 46)" />
          <path d="M24 38h10M23 48h12M43 40h13M44 50h12" stroke="#5E4631" strokeWidth="1.8" strokeLinecap="round" opacity="0.6" />
        </svg>
      );
    case 'lau':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <path d="M40 16c6 0 10 6 10 14 0 6 11 12 11 24 0 11-9 16-21 16s-21-5-21-16c0-12 11-18 11-24 0-8 4-14 10-14z" fill="#7CC065" stroke="#3E7A2D" strokeWidth="2.5" />
          <path d="M40 10v8" stroke="#3E7A2D" strokeWidth="4" strokeLinecap="round" />
          <path d="M32 48c0 6 2 11 6 14" stroke="#B7E4A6" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.7" />
        </svg>
      );
    case 'kumra':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <path d="M40 20v-7c0-3 4-4 7-3" stroke="#3F7A2E" strokeWidth="4" strokeLinecap="round" fill="none" />
          <ellipse cx="40" cy="46" rx="26" ry="20" fill="#EA8423" stroke="#9B4D0E" strokeWidth="2.2" />
          <ellipse cx="40" cy="46" rx="15" ry="20" fill="#F29534" stroke="#9B4D0E" strokeWidth="1.8" />
          <ellipse cx="40" cy="46" rx="6" ry="20" fill="#F7A74C" stroke="#9B4D0E" strokeWidth="1.5" />
        </svg>
      );
    case 'red_spinach':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <path d="M40 66V28" stroke="#A61D4C" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M38 66l-10-22M42 66l10-22" stroke="#A61D4C" strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="40" cy="24" rx="12" ry="15" fill="#C92E63" />
          <ellipse cx="24" cy="36" rx="10" ry="13" fill="#B52254" transform="rotate(-28 24 36)" />
          <ellipse cx="56" cy="36" rx="10" ry="13" fill="#D13B6E" transform="rotate(28 56 36)" />
          <path d="M32 54h16" stroke="#C8A96A" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case 'green_chili':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <path d="M22 24c4-6 14 2 22 14 10 15 16 26 10 29-7 3-20-6-29-20-6-9-6-18-3-23z" fill="#239E40" stroke="#125C24" strokeWidth="2.2" />
          <path d="M24 22l-5-8" stroke="#125C24" strokeWidth="3" strokeLinecap="round" />
          <path d="M56 18c5 3 4 14-4 27-8 14-20 23-26 20-4-2 0-12 9-25 8-13 17-24 21-22z" fill="#1B8535" stroke="#0F4A1E" strokeWidth="2.2" />
          <path d="M56 18l5-8" stroke="#0F4A1E" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'lemon':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <circle cx="32" cy="45" r="18" fill="#F0CF26" stroke="#A68C0B" strokeWidth="2.2" />
          <circle cx="51" cy="40" r="15" fill="#77B843" stroke="#3F701C" strokeWidth="2.2" />
          <circle cx="26" cy="39" r="3" fill="#FFF7B3" opacity="0.8" />
          <path d="M46 25c2-4 7-5 11-3-2 4-6 6-11 3z" fill="#2F7D32" />
        </svg>
      );
    case 'coriander':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <path d="M40 66V30M40 50l-12-12M40 46l14-14M40 60l-9-8" stroke="#2D7D3E" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="40" cy="24" r="9" fill="#32A852" />
          <circle cx="25" cy="34" r="8" fill="#288F45" />
          <circle cx="55" cy="30" r="8.5" fill="#3AB55C" />
          <circle cx="32" cy="22" r="6" fill="#3BB85D" />
          <circle cx="49" cy="20" r="6" fill="#288F45" />
          <path d="M34 58h12" stroke="#D1A666" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );
    case 'carrot':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <g transform="rotate(30 40 42)">
            <path d="M30 28c0-5 20-5 20 0L43 66c-1 4-5 4-6 0L30 28z" fill="#F26A1B" stroke="#A63F08" strokeWidth="2.2" />
            <path d="M34 38h7M38 48h6M37 57h4" stroke="#B84B0F" strokeWidth="2" strokeLinecap="round" />
            <path d="M40 24L33 11M40 24l0-14M40 24l7-13" stroke="#2F8A3A" strokeWidth="3.5" strokeLinecap="round" />
          </g>
        </svg>
      );
    case 'cauliflower':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <path d="M18 48c0 12 10 20 22 20s22-8 22-20c0-6-4-10-4-10H22s-4 4-4 10z" fill="#4E9942" stroke="#2D6125" strokeWidth="2.2" />
          <circle cx="28" cy="36" r="12" fill="#F7F4E8" stroke="#CFC7B2" strokeWidth="2" />
          <circle cx="52" cy="36" r="12" fill="#F7F4E8" stroke="#CFC7B2" strokeWidth="2" />
          <circle cx="40" cy="27" r="13" fill="#FFFDF5" stroke="#CFC7B2" strokeWidth="2" />
          <circle cx="40" cy="40" r="11" fill="#FFFDF5" />
        </svg>
      );
    case 'cabbage':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <circle cx="40" cy="42" r="24" fill="#63B05B" stroke="#2E6B29" strokeWidth="2.5" />
          <path d="M24 32c6 6 8 18 6 28M56 32c-6 6-8 18-6 28" stroke="#2E6B29" strokeWidth="2" fill="none" opacity="0.6" />
          <path d="M40 20c-8 10-8 28 0 42 8-14 8-32 0-42z" fill="#9BD692" stroke="#2E6B29" strokeWidth="1.8" />
        </svg>
      );
    case 'cucumber':
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <g transform="rotate(-30 40 40)">
            <rect x="28" y="14" width="18" height="52" rx="9" fill="#328F46" stroke="#1A5427" strokeWidth="2.2" />
            <circle cx="34" cy="26" r="1.6" fill="#77C986" />
            <circle cx="41" cy="36" r="1.6" fill="#77C986" />
            <circle cx="34" cy="48" r="1.6" fill="#77C986" />
            <circle cx="41" cy="56" r="1.6" fill="#77C986" />
          </g>
          <circle cx="52" cy="52" r="13" fill="#2F8A43" stroke="#1A5427" strokeWidth="2" />
          <circle cx="52" cy="52" r="10" fill="#DDF2DF" />
          <circle cx="49" cy="50" r="1.5" fill="#7AB882" />
          <circle cx="55" cy="50" r="1.5" fill="#7AB882" />
          <circle cx="52" cy="55" r="1.5" fill="#7AB882" />
        </svg>
      );
    default:
      if (iconKey.startsWith('fish:shrimp')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M22 48c0-16 14-28 30-24 10 2 12 10 8 16-4 5-10 4-14 0-6-5-16-2-16 8 0 8 6 14 14 14" fill="#F97352" stroke="#B93822" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="52" cy="30" r="2.5" fill="#1E293B" />
            <path d="M60 28c6-4 10-2 12 2M58 34c7 2 10 6 10 10" stroke="#B93822" strokeWidth="2" fill="none" strokeLinecap="round" />
            <path d="M36 58l-8 8M44 60l-4 10M24 52l-10 4" stroke="#B93822" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        );
      }
      if (iconKey.startsWith('fish:')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M12 40c10-16 32-20 46-8l12-10v36l-12-10c-14 12-36 8-46-8z" fill="#38A3C7" stroke="#0B5D8F" strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M26 27c-6 8-6 18 0 26" stroke="#0B5D8F" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            <path d="M36 28c-3 8-3 16 0 24M45 31c-2 6-2 12 0 18" stroke="#E0F2FE" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.85" />
            <circle cx="22" cy="37" r="2.8" fill="#0F172A" />
            <circle cx="21.2" cy="36.2" r="0.9" fill="#FFFFFF" />
          </svg>
        );
      }
      if (iconKey.startsWith('meat:chicken') || iconKey.startsWith('meat:sonali') || iconKey.startsWith('meat:duck')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M46 52l14 12" stroke="#F8FAFC" strokeWidth="6" strokeLinecap="round" />
            <circle cx="62" cy="61" r="4" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
            <circle cx="57" cy="66" r="4" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
            <path d="M18 38c0-13 11-22 24-22 10 0 18 8 18 18 0 14-12 24-26 24-9 0-16-9-16-20z" fill="#D97742" stroke="#9A3412" strokeWidth="2.5" />
            <ellipse cx="34" cy="32" rx="8" ry="5" fill="#F3A675" opacity="0.6" transform="rotate(-20 34 32)" />
          </svg>
        );
      }
      if (iconKey.startsWith('meat:')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M14 44c0-15 12-26 28-26 14 0 24 9 24 22 0 15-12 24-28 24S14 57 14 44z" fill="#B91C1C" stroke="#7F1D1D" strokeWidth="2.5" />
            <path d="M22 44c0-10 8-18 19-18 9 0 16 6 16 14 0 10-8 16-19 16s-16-5-16-12z" fill="#DC2626" opacity="0.85" />
            <circle cx="38" cy="41" r="7" fill="#FEF2F2" stroke="#E5E7EB" strokeWidth="2" />
            <path d="M27 50c6 2 14 1 22-4" stroke="#FCA5A5" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity="0.8" />
          </svg>
        );
      }
      if (iconKey.startsWith('fruit:banana')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M22 18c2 22 14 40 38 44-10 6-26 6-36-6-10-11-12-26-8-38h6z" fill="#FACC15" stroke="#A16207" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M32 16c2 20 12 36 32 40-8 5-22 4-30-6-8-10-10-24-7-34h5z" fill="#FDE047" stroke="#A16207" strokeWidth="2" strokeLinejoin="round" />
            <path d="M21 15h12" stroke="#713F12" strokeWidth="4" strokeLinecap="round" />
          </svg>
        );
      }
      if (iconKey.startsWith('fruit:mango')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M40 16c4-6 12-8 18-4-4 8-12 10-18 4z" fill="#16A34A" />
            <path d="M40 14v8" stroke="#78350F" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M42 20c14 0 22 12 20 26-2 15-16 24-28 22-12-2-18-12-14-26 3-11 10-22 22-22z" fill="#F59E0B" stroke="#B45309" strokeWidth="2.2" />
            <ellipse cx="46" cy="36" rx="6" ry="10" fill="#FDE68A" opacity="0.6" transform="rotate(15 46 36)" />
          </svg>
        );
      }
      if (iconKey.startsWith('fruit:apple')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M40 16c4-6 11-7 16-3-4 7-11 8-16 3z" fill="#16A34A" />
            <path d="M40 14v9" stroke="#78350F" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M40 24c-7-4-20-2-22 14-2 16 8 30 16 30 3 0 5-2 6-2s3 2 6 2c8 0 18-14 16-30-2-16-15-18-22-14z" fill="#DC2626" stroke="#991B1B" strokeWidth="2.2" />
            <ellipse cx="29" cy="38" rx="4" ry="8" fill="#FCA5A5" opacity="0.55" transform="rotate(-15 29 38)" />
          </svg>
        );
      }
      if (iconKey.startsWith('fruit:orange')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M40 18c4-6 11-7 16-3-4 7-11 8-16 3z" fill="#16A34A" />
            <circle cx="40" cy="44" r="24" fill="#F97316" stroke="#C2410C" strokeWidth="2.2" />
            <circle cx="31" cy="36" r="4" fill="#FED7AA" opacity="0.65" />
            <circle cx="49" cy="52" r="1.8" fill="#C2410C" opacity="0.45" />
            <circle cx="52" cy="40" r="1.5" fill="#C2410C" opacity="0.45" />
          </svg>
        );
      }
      if (iconKey.startsWith('fruit:coconut')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M40 12v10" stroke="#78350F" strokeWidth="4" strokeLinecap="round" />
            <path d="M40 18c15 0 24 14 22 30-2 13-11 20-22 20s-20-7-22-20c-2-16 7-30 22-30z" fill="#52A347" stroke="#2D6A26" strokeWidth="2.3" />
            <path d="M40 18v50M28 24c4 14 4 30 0 40M52 24c-4 14-4 30 0 40" stroke="#2D6A26" strokeWidth="1.6" fill="none" opacity="0.5" />
          </svg>
        );
      }
      if (iconKey.startsWith('fruit:')) {
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M40 18c4-5 10-6 14-2-3 6-10 7-14 2z" fill="#15803D" />
            <circle cx="40" cy="44" r="22" fill="#65A30D" stroke="#365314" strokeWidth="2.2" />
            <circle cx="32" cy="37" r="4" fill="#ECFCCB" opacity="0.6" />
          </svg>
        );
      }
      if (iconKey.startsWith('rtc:')) {
        if (iconKey === 'rtc:potato') {
          return (
            <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
              <path d="M14 42c0 14 11 24 26 24s26-10 26-24H14z" fill="#0F766E" stroke="#115E59" strokeWidth="2" />
              <rect x="20" y="29" width="12" height="12" rx="3" fill="#FDE047" stroke="#A16207" strokeWidth="1.8" transform="rotate(-12 26 35)" />
              <rect x="34" y="25" width="13" height="13" rx="3" fill="#FACC15" stroke="#A16207" strokeWidth="1.8" transform="rotate(8 40 31)" />
              <rect x="48" y="30" width="11" height="11" rx="3" fill="#FEF08A" stroke="#A16207" strokeWidth="1.8" transform="rotate(14 53 35)" />
              <rect x="26" y="38" width="12" height="9" rx="2.5" fill="#FACC15" stroke="#A16207" strokeWidth="1.6" />
              <rect x="40" y="37" width="12" height="9" rx="2.5" fill="#FDE047" stroke="#A16207" strokeWidth="1.6" />
            </svg>
          );
        }
        if (iconKey === 'rtc:onion') {
          return (
            <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
              <path d="M14 42c0 14 11 24 26 24s26-10 26-24H14z" fill="#0F766E" stroke="#115E59" strokeWidth="2" />
              <path d="M22 41c2-11 10-16 18-16s16 5 18 16" fill="none" stroke="#9D174D" strokeWidth="4.5" strokeLinecap="round" />
              <path d="M27 41c2-8 7-11 13-11s11 3 13 11" fill="none" stroke="#EC4899" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M32 41c1.5-5 4.5-7 8-7s6.5 2 8 7" fill="none" stroke="#FBCFE8" strokeWidth="3" strokeLinecap="round" />
            </svg>
          );
        }
        if (iconKey === 'rtc:fish' || iconKey === 'rtc:shrimp') {
          return (
            <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
              <path d="M14 44c0 12 11 22 26 22s26-10 26-22H14z" fill="#0F766E" stroke="#115E59" strokeWidth="2" />
              <ellipse cx="32" cy="36" rx="11" ry="12" fill={iconKey === 'rtc:shrimp' ? '#FB923C' : '#E2E8F0'} stroke={iconKey === 'rtc:shrimp' ? '#C2410C' : '#0369A1'} strokeWidth="2.2" />
              <ellipse cx="48" cy="38" rx="10" ry="11" fill={iconKey === 'rtc:shrimp' ? '#FDBA74' : '#F8FAFC'} stroke={iconKey === 'rtc:shrimp' ? '#C2410C' : '#0369A1'} strokeWidth="2.2" />
              <circle cx="32" cy="36" r="3" fill={iconKey === 'rtc:shrimp' ? '#FED7AA' : '#FCA5A5'} />
              <circle cx="48" cy="38" r="2.8" fill={iconKey === 'rtc:shrimp' ? '#FED7AA' : '#FCA5A5'} />
            </svg>
          );
        }
        if (iconKey === 'rtc:meat') {
          return (
            <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
              <path d="M14 42c0 14 11 24 26 24s26-10 26-24H14z" fill="#0F766E" stroke="#115E59" strokeWidth="2" />
              <rect x="20" y="29" width="13" height="12" rx="4" fill="#DC2626" stroke="#7F1D1D" strokeWidth="1.8" transform="rotate(-8 26 35)" />
              <rect x="35" y="26" width="13" height="12" rx="4" fill="#B91C1C" stroke="#7F1D1D" strokeWidth="1.8" transform="rotate(6 41 32)" />
              <rect x="49" y="30" width="11" height="11" rx="3.5" fill="#EF4444" stroke="#7F1D1D" strokeWidth="1.8" transform="rotate(10 54 35)" />
            </svg>
          );
        }
        if (iconKey === 'rtc:spice') {
          return (
            <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
              <path d="M14 42c0 14 11 24 26 24s26-10 26-24H14z" fill="#0F766E" stroke="#115E59" strokeWidth="2" />
              <ellipse cx="29" cy="36" rx="7" ry="10" fill="#FEF3C7" stroke="#A16207" strokeWidth="2" transform="rotate(-18 29 36)" />
              <ellipse cx="41" cy="33" rx="7" ry="10" fill="#FFFBEB" stroke="#A16207" strokeWidth="2" />
              <ellipse cx="52" cy="36" rx="7" ry="10" fill="#FDE68A" stroke="#A16207" strokeWidth="2" transform="rotate(18 52 36)" />
            </svg>
          );
        }
        return (
          <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
            <path d="M14 42c0 14 11 24 26 24s26-10 26-24H14z" fill="#0F766E" stroke="#115E59" strokeWidth="2" />
            <circle cx="28" cy="35" r="7" fill="#F97316" stroke="#C2410C" strokeWidth="1.8" />
            <rect x="37" y="27" width="12" height="10" rx="3" fill="#22C55E" stroke="#15803D" strokeWidth="1.8" transform="rotate(12 43 32)" />
            <circle cx="51" cy="36" r="6" fill="#FACC15" stroke="#A16207" strokeWidth="1.8" />
            <circle cx="38" cy="39" r="6" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.8" />
          </svg>
        );
      }
      return (
        <svg viewBox="0 0 80 80" className="w-4/5 h-4/5" aria-hidden="true">
          <circle cx="40" cy="44" r="21" fill="#46A049" stroke="#215B24" strokeWidth="2.2" />
          <path d="M40 22c-2-8 6-12 12-10-2 8-7 11-12 10z" fill="#2E7D32" />
        </svg>
      );
  }
}

export const MarketArtwork: React.FC<{ market: MarketKey; className?: string }> = ({
  market,
  className = 'w-full h-full',
}) => {
  return (
    <img
      src={MARKET_BANNER_IMAGES[market]}
      alt={MARKET_MAP[market].label}
      loading="eager"
      className={`object-cover ${className}`}
    />
  );
};

export const VegVisual: React.FC<VegVisualProps> = ({
  imageUrl,
  iconKey = 'potato',
  name,
  className = '',
  grayscale = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const palette = VEG_PALETTES[iconKey] ?? { bg: '#EAF5EC', accent: '#1E7E34', secondary: '#145A24' };

  const showImg = Boolean(imageUrl && imageUrl.trim().length > 0 && !imgFailed);

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center ${
        grayscale ? 'grayscale opacity-65' : ''
      } ${className}`}
      style={showImg ? undefined : { backgroundColor: palette.bg }}
    >
      {showImg ? (
        <img
          src={imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <VegArtwork iconKey={iconKey} />
      )}
    </div>
  );
};
