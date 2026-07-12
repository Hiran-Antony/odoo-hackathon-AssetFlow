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
          <div className="flex border-b border-line pb-2 mb-2">
            <div className="w-16 shrink-0 text-xs text-slate-500 font-medium pt-1 text-right pr-4">Time</div>
            {daysInWeek.map(d => (
              <div key={d.toISOString()} className={`flex-1 text-center text-sm ${d.toDateString() === new Date().toDateString() ? 'text-primary font-bold' : 'text-slate-400'}`}>
                <div className="text-xs uppercase">{d.toLocaleDateString(undefined, { weekday: 'short' })}</div>
                <div>{d.getDate()}</div>
              </div>
            ))}
          </div>

          {/* Grid */}
          <div className="relative flex border-l border-t border-line mt-4">
            {/* Time column */}
            <div className="w-16 shrink-0 border-r border-line/50">
              {hours.map(h => (
                <div key={h} className="h-[60px] border-b border-line/50 relative">
                  <div className="absolute -top-2.5 right-2 text-xs text-slate-500 bg-bg px-1">{h}:00</div>
                </div>
              ))}
            </div>

            {/* Day columns */}
            {daysInWeek.map((d) => {
              const dayBookings = getDayBookings(d);
              return (
                <div key={d.toISOString()} className="flex-1 relative border-r border-line/50">
                  {/* Background cells */}
                  {hours.map(h => (
                    <div key={h} className="h-[60px] border-b border-line/50"></div>
                  ))}
                  
                  {/* Events for this day */}
                  {dayBookings.map(b => {
                    const start = new Date(b.startTime);
                    const end = new Date(b.endTime);
                    const startHour = start.getHours() + start.getMinutes() / 60;
                    const endHour = end.getHours() + end.getMinutes() / 60;
                    
                    if (startHour >= 20 || endHour <= 8) return null; // Outside view

                    const clampedStart = Math.max(8, startHour);
                    const clampedEnd = Math.min(20, endHour);
                    
                    const top = (clampedStart - 8) * 60;
                    const height = (clampedEnd - clampedStart) * 60;
                    
                    return (
                      <div 
                        key={b.id} 
                        className="absolute bg-primary/20 border-l-2 border-primary rounded-r p-1 text-[10px] overflow-hidden hover:z-10 hover:bg-primary/30 transition-colors cursor-pointer shadow-sm"
                        style={{ 
                          top: `${top}px`, 
                          height: `${height}px`, 
                          left: '4px', 
                          right: '4px'
                        }}
                        title={`${fmtDateTime(b.startTime)} - ${fmtDateTime(b.endTime)}\n${b.asset.tag} by ${b.user.name}`}
                      >
                        <div className="font-bold text-primary leading-tight truncate">{b.asset.tag}</div>
                        <div className="text-slate-300 leading-tight truncate">{b.user.name}</div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
