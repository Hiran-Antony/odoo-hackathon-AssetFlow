import { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fmtDateTime } from '@/lib/client';

type Booking = {
  id: string; startTime: string; endTime: string; status: string;
  asset: { id: string; tag: string; name: string };
  user: { id: string; name: string };
};

export function BookingCalendar({ bookings }: { bookings: Booking[] }) {
  const [currentDate, setCurrentDate] = useState(new Date());

  const daysInWeek = useMemo(() => {
    const d = new Date(currentDate);
    d.setHours(0, 0, 0, 0);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday start
    const startOfWeek = new Date(d.setDate(diff));
    
    return Array.from({ length: 7 }).map((_, i) => {
      const date = new Date(startOfWeek);
      date.setDate(date.getDate() + i);
      return date;
    });
  }, [currentDate]);

  const prevWeek = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() - 7);
    setCurrentDate(d);
  };

  const nextWeek = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + 7);
    setCurrentDate(d);
  };

  const hours = Array.from({ length: 12 }).map((_, i) => i + 8); // 8 AM to 7 PM

  const getDayBookings = (date: Date) => {
    return bookings.filter(b => {
      const start = new Date(b.startTime);
      return start.toDateString() === date.toDateString();
    });
  };

  return (
    <div className="card mt-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-slate-200">Weekly Calendar</h3>
        <div className="flex items-center gap-2">
          <button onClick={prevWeek} className="p-1 hover:bg-white/10 rounded"><ChevronLeft size={18} /></button>
          <span className="text-sm font-medium">
            {daysInWeek[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} - {daysInWeek[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          </span>
          <button onClick={nextWeek} className="p-1 hover:bg-white/10 rounded"><ChevronRight size={18} /></button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[600px]">
          {/* Header */}
          <div className="grid grid-cols-8 border-b border-line pb-2 mb-2">
            <div className="text-xs text-slate-500 font-medium pt-1">Time</div>
            {daysInWeek.map(d => (
              <div key={d.toISOString()} className={`text-center text-sm ${d.toDateString() === new Date().toDateString() ? 'text-primary font-bold' : 'text-slate-400'}`}>
                <div className="text-xs uppercase">{d.toLocaleDateString(undefined, { weekday: 'short' })}</div>
                <div>{d.getDate()}</div>
              </div>
            ))}
          </div>

          {/* Grid */}
          <div className="relative border-l border-line">
            {hours.map(h => (
              <div key={h} className="grid grid-cols-8 border-b border-line/50 min-h-[60px]">
                <div className="text-xs text-slate-500 pr-2 -translate-y-2">{h}:00</div>
                {daysInWeek.map((d, i) => (
                  <div key={i} className="border-l border-line/50 relative">
                  </div>
                ))}
              </div>
            ))}

            {/* Overlays */}
            {daysInWeek.map((d, colIndex) => {
              const dayBookings = getDayBookings(d);
              return dayBookings.map(b => {
                const start = new Date(b.startTime);
                const end = new Date(b.endTime);
                
                const startHour = start.getHours() + start.getMinutes() / 60;
                const endHour = end.getHours() + end.getMinutes() / 60;
                
                if (startHour >= 20 || endHour <= 8) return null; // Outside calendar view

                const clampedStart = Math.max(8, startHour);
                const clampedEnd = Math.min(20, endHour);
                
                const top = (clampedStart - 8) * 60;
                const height = (clampedEnd - clampedStart) * 60;
                
                return (
                  <div 
                    key={b.id} 
                    className="absolute bg-primary/20 border-l-2 border-primary rounded-r p-1 text-[10px] overflow-hidden hover:z-10 hover:bg-primary/30 transition-colors cursor-pointer"
                    style={{ 
                      top: `${top}px`, 
                      height: `${height}px`, 
                      left: `calc(${12.5 * (colIndex + 1)}% + 4px)`, 
                      width: `calc(12.5% - 8px)`
                    }}
                    title={`${fmtDateTime(b.startTime)} - ${fmtDateTime(b.endTime)}\n${b.asset.tag} by ${b.user.name}`}
                  >
                    <div className="font-bold text-primary leading-tight truncate">{b.asset.tag}</div>
                    <div className="text-slate-300 leading-tight truncate">{b.user.name}</div>
                  </div>
                );
              });
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
