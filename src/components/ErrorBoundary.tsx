import React, { Component, type ReactNode } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || 'অজানা সমস্যা হয়েছে' };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'দুঃখিত, অ্যাপে একটি সাময়িক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed?.error?.includes('permission') || parsed?.error?.includes('Missing or insufficient')) {
          friendly = 'এই তথ্য দেখার বা পরিবর্তনের অনুমতি আপনার অ্যাকাউন্টে নেই।';
        }
      } catch {
        // Non-JSON error message
      }

      return (
        <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white rounded-3xl p-8 border border-slate-200 text-center space-y-5">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-bold text-[#111B21]">কিছু একটা সমস্যা হয়েছে</h1>
              <p className="text-base text-[#54656F] leading-relaxed">{friendly}</p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] bg-[#075E54] hover:bg-[#064e46] text-white font-semibold rounded-2xl flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
            >
              <RefreshCw className="w-5 h-5" />
              আবার চালু করুন
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
