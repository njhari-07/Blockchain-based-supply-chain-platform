"use client";

import { useState } from "react";
import {
  Factory,
  Package,
  Pause,
  Play,
  Store,
  Truck,
  Warehouse,
} from "lucide-react";

const stops = [
  { label: "Manufacturing", Icon: Factory },
  { label: "Distribution", Icon: Warehouse },
  { label: "Retail", Icon: Store },
  { label: "Delivery", Icon: Truck },
];

export default function ShipmentRoute() {
  const [paused, setPaused] = useState(false);

  return (
    <figcaption className="shipment-route" data-paused={paused}>
      <div className="route-heading">
        <span>Example shipment route</span>
        <button
          className="route-control"
          type="button"
          onClick={() => setPaused(!paused)}
          aria-label={
            paused ? "Play shipment animation" : "Pause shipment animation"
          }
        >
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
      </div>
      <div className="route-stops">
        <div className="route-rail" aria-hidden="true">
          <span className="route-parcel">
            <Package size={14} />
          </span>
        </div>
        <ol>
          {stops.map(({ label, Icon }) => (
            <li key={label}>
              <Icon size={21} strokeWidth={1.65} aria-hidden="true" />
              <span>{label}</span>
            </li>
          ))}
        </ol>
      </div>
    </figcaption>
  );
}
