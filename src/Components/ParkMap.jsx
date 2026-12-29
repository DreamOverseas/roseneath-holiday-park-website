import React from "react";
import { useTranslation } from "react-i18next";

export default function ParkMap({ bookingUrl }) {
  const { t } = useTranslation();
  return (
    <section id="park-map" className="container py-4" style={{ scrollMarginTop: 100 }}>
      <a className="d-block text-decoration-none text-dark"
         href={bookingUrl}>
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
          <h2 className="h3 mb-0">{t("park_map")}</h2>
          <span className="btn btn-success rounded-pill px-3">{t("map_booking")} →</span>
        </div>
        <img className="w-100 h-auto rounded border shadow-sm" src="/park-map.png"
             alt={t("park_map")} loading="lazy" width="3175" height="2619" />
      </a>
    </section>
  );
}
