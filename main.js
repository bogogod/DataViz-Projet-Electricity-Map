const DATA_PATH = "data/share-electricity-renewables.csv";
const MAP_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

const EU27 = [
  "Austria",
  "Belgium",
  "Bulgaria",
  "Croatia",
  "Cyprus",
  "Czechia",
  "Denmark",
  "Estonia",
  "Finland",
  "France",
  "Germany",
  "Greece",
  "Hungary",
  "Ireland",
  "Italy",
  "Latvia",
  "Lithuania",
  "Luxembourg",
  "Malta",
  "Netherlands",
  "Poland",
  "Portugal",
  "Romania",
  "Slovakia",
  "Slovenia",
  "Spain",
  "Sweden",
];

const mapToOwidName = {
  "Czech Republic": "Czechia",
};

const owidToMapName = {
  Czechia: "Czech Republic",
};

const tooltip = d3.select("#tooltip");
const mapContainer = d3.select("#map");
const legendContainer = d3.select("#legend");
const detailTitle = d3.select("#detailTitle");
const detailStats = d3.select("#detailStats");
const lineContainer = d3.select("#line");

const startInput = document.getElementById("startYear");
const endInput = document.getElementById("endYear");
const startLabel = document.getElementById("startYearLabel");
const endLabel = document.getElementById("endYearLabel");

function normalizeName(name) {
  return name ? name.replace(/\s+/g, " ").trim() : "";
}

function featureToOwidName(feature) {
  const raw = normalizeName(feature.properties.name);
  return mapToOwidName[raw] || raw;
}

function owidNameToMap(name) {
  return owidToMapName[name] || name;
}

function formatValue(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return "n/a";
  return `${v.toFixed(1)}%`;
}

function formatGrowth(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return "n/a";
  return `${v.toFixed(1)} pp`;
}

Promise.all([d3.csv(DATA_PATH, d3.autoType), d3.json(MAP_URL)])
  .then(([rows, world]) => {
    const valueKey = rows.columns.find(
      (col) => !["Entity", "Code", "Year"].includes(col)
    );

    const data = rows
      .filter((d) => EU27.includes(d.Entity))
      .map((d) => ({
        country: d.Entity,
        year: d.Year,
        value: d[valueKey],
      }));

    const years = Array.from(new Set(data.map((d) => d.year))).sort(
      (a, b) => a - b
    );
    const minYear = years[0];
    const maxYear = years[years.length - 1];
    const defaultStart = years.includes(2010) ? 2010 : minYear;

    startInput.min = minYear;
    startInput.max = maxYear - 1;
    startInput.value = defaultStart;

    endInput.min = minYear + 1;
    endInput.max = maxYear;
    endInput.value = maxYear;

    startLabel.textContent = defaultStart;
    endLabel.textContent = maxYear;

    const byCountry = d3.group(data, (d) => d.country);

    const features = topojson.feature(world, world.objects.countries).features;
    const euFeatures = features.filter((f) => EU27.includes(featureToOwidName(f)));

    const svg = mapContainer.append("svg");
    const g = svg.append("g");

    const path = d3.geoPath();
    const colorScale = d3.scaleSequential(d3.interpolateYlGn);

    function computeGrowth(startYear, endYear) {
      const growthByCountry = new Map();
      EU27.forEach((country) => {
        const series = (byCountry.get(country) || []).sort((a, b) => a.year - b.year);
        const start = series.find((d) => d.year === startYear);
        const end = series.find((d) => d.year === endYear);
        if (start && end) {
          growthByCountry.set(country, end.value - start.value);
        } else {
          growthByCountry.set(country, null);
        }
      });
      return growthByCountry;
    }

    function computeLatest(startYear, endYear) {
      const latestByCountry = new Map();
      EU27.forEach((country) => {
        const series = (byCountry.get(country) || []).sort((a, b) => a.year - b.year);
        const start = series.find((d) => d.year === startYear);
        const end = series.find((d) => d.year === endYear);
        latestByCountry.set(country, {
          start: start ? start.value : null,
          end: end ? end.value : null,
        });
      });
      return latestByCountry;
    }

    function drawLegend(scale) {
      legendContainer.selectAll("*").remove();
      const width = legendContainer.node().clientWidth || 320;
      const height = 12;
      const legendSvg = legendContainer
        .append("svg")
        .attr("width", width)
        .attr("height", 40);

      const defs = legendSvg.append("defs");
      const gradient = defs
        .append("linearGradient")
        .attr("id", "legend-gradient")
        .attr("x1", "0%")
        .attr("x2", "100%");

      const stops = d3.range(0, 1.01, 0.1);
      stops.forEach((s) => {
        gradient
          .append("stop")
          .attr("offset", `${s * 100}%`)
          .attr("stop-color", scale(scale.domain()[0] + s * (scale.domain()[1] - scale.domain()[0])));
      });

      legendSvg
        .append("rect")
        .attr("x", 0)
        .attr("y", 0)
        .attr("width", width)
        .attr("height", height)
        .attr("fill", "url(#legend-gradient)")
        .attr("rx", 6);

      const axisScale = d3
        .scaleLinear()
        .domain(scale.domain())
        .range([0, width]);

      const axis = d3.axisBottom(axisScale).ticks(5).tickSize(4);

      legendSvg
        .append("g")
        .attr("transform", "translate(0, 16)")
        .call(axis)
        .selectAll("text")
        .style("font-size", "11px");
    }

    function updateMap() {
      const startYear = Number(startInput.value);
      const endYear = Number(endInput.value);

      if (startYear >= endYear) {
        if (this === startInput) {
          endInput.value = startYear + 1;
        } else {
          startInput.value = endYear - 1;
        }
      }

      const startYearSafe = Number(startInput.value);
      const endYearSafe = Number(endInput.value);
      startLabel.textContent = startYearSafe;
      endLabel.textContent = endYearSafe;

      const growthByCountry = computeGrowth(startYearSafe, endYearSafe);
      const latestByCountry = computeLatest(startYearSafe, endYearSafe);

      const values = Array.from(growthByCountry.values()).filter(
        (v) => v !== null && !Number.isNaN(v)
      );

      const extent = d3.extent(values);
      colorScale.domain([Math.min(0, extent[0] || 0), extent[1] || 0]);
      drawLegend(colorScale);

      const width = mapContainer.node().clientWidth;
      const height = 480;
      svg.attr("width", width).attr("height", height);

      const projection = d3.geoMercator();
      projection.fitSize([width, height], {
        type: "FeatureCollection",
        features: euFeatures,
      });

      path.projection(projection);

      const paths = g.selectAll("path").data(euFeatures, (d) => d.properties.name);

      paths
        .join(
          (enter) =>
            enter
              .append("path")
              .attr("stroke", "#f5f1e8")
              .attr("stroke-width", 1.2)
              .attr("d", path)
              .attr("fill", (d) => {
                const country = featureToOwidName(d);
                const value = growthByCountry.get(country);
                return value === null ? "#e6e1d8" : colorScale(value);
              }),
          (update) => update,
          (exit) => exit.remove()
        )
        .on("mousemove", (event, d) => {
          const country = featureToOwidName(d);
          const value = growthByCountry.get(country);
          const latest = latestByCountry.get(country) || { start: null, end: null };
          tooltip
            .style("opacity", 1)
            .style("left", `${event.pageX}px`)
            .style("top", `${event.pageY}px`)
            .html(
              `<strong>${owidNameToMap(country)}</strong><br/>` +
                `Growth: ${formatGrowth(value)}<br/>` +
                `Start: ${formatValue(latest.start)}<br/>` +
                `End: ${formatValue(latest.end)}`
            );
        })
        .on("mouseout", () => tooltip.style("opacity", 0))
        .on("click", (_, d) => {
          const country = featureToOwidName(d);
          renderDetail(country, byCountry.get(country) || []);
        })
        .transition()
        .duration(400)
        .attr("fill", (d) => {
          const country = featureToOwidName(d);
          const value = growthByCountry.get(country);
          return value === null ? "#e6e1d8" : colorScale(value);
        });
    }

    function renderDetail(country, series) {
      const sorted = [...series].sort((a, b) => a.year - b.year);
      if (!sorted.length) {
        detailTitle.text("No data available");
        detailStats.html("<div>Check the dataset coverage.</div>");
        lineContainer.selectAll("*").remove();
        return;
      }

      detailTitle.text(country);
      const latest = sorted[sorted.length - 1];
      const first = sorted[0];
      detailStats.html(
        `<div>First year: ${first.year} (${formatValue(first.value)})</div>` +
          `<div>Latest year: ${latest.year} (${formatValue(latest.value)})</div>`
      );

      lineContainer.selectAll("*").remove();
      const width = lineContainer.node().clientWidth || 320;
      const height = 260;
      const margin = { top: 16, right: 10, bottom: 30, left: 36 };

      const svg = lineContainer
        .append("svg")
        .attr("width", width)
        .attr("height", height);

      const x = d3
        .scaleLinear()
        .domain(d3.extent(sorted, (d) => d.year))
        .range([margin.left, width - margin.right]);

      const y = d3
        .scaleLinear()
        .domain([0, d3.max(sorted, (d) => d.value) || 0])
        .nice()
        .range([height - margin.bottom, margin.top]);

      const line = d3
        .line()
        .x((d) => x(d.year))
        .y((d) => y(d.value));

      svg
        .append("path")
        .datum(sorted)
        .attr("fill", "none")
        .attr("stroke", "#1b8d5a")
        .attr("stroke-width", 2.4)
        .attr("d", line);

      svg
        .append("g")
        .attr("transform", `translate(0,${height - margin.bottom})`)
        .call(d3.axisBottom(x).ticks(6).tickFormat(d3.format("d")))
        .selectAll("text")
        .style("font-size", "11px");

      svg
        .append("g")
        .attr("transform", `translate(${margin.left},0)`)
        .call(d3.axisLeft(y).ticks(5))
        .selectAll("text")
        .style("font-size", "11px");
    }

    updateMap();

    startInput.addEventListener("input", updateMap);
    endInput.addEventListener("input", updateMap);
    window.addEventListener("resize", updateMap);
  })
  .catch((error) => {
    mapContainer.html(
      `<div class="note">Failed to load data. Check that ${DATA_PATH} exists and is served by your local server.</div>`
    );
    console.error(error);
  });
