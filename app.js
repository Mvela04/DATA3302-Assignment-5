(async function() {
  const csvPath = "./data/traffic_total_deaths.csv";
  const geoPath = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson";
  const regionSelect = d3.select("#region-select");
  const yearSlider = d3.select("#year-slider");
  const yearOutput = d3.select("#year-output");
  const mapSvg = d3.select("#world-map");
  const trendSvg = d3.select("#trend-line-chart");
  const continentCompareControls = d3.select("#continent-compare-controls");
  const continentCompareSelect = d3.select("#continent-compare-select");
  const continentCompareButton = d3.select("#continent-compare-button");
  const compareButton = d3.select("#compare-button");
  const deselectButton = d3.select("#deselect-button");
  const resetButton = d3.select("#reset-button");
  const comparePanel = d3.select("#compare-panel");
  const comparisonChartWrap = d3.select("#comparison-chart-wrap");
  const comparisonChart = d3.select("#comparison-chart");
  const tooltip = d3.select("#tooltip");
  const analysisByRegion = {
    World: "The worldwide estimated traffic-death total rose from about 1.03 million in 1980 to about 1.34 million in 2023. This overall increase hides different regional trends: Africa’s total rose sharply, Europe’s fell, and Asia peaked around 2007 before declining.North america went down as well, but its still near its 1980 value. South america has had a slow increase since 1980.These totals are not adjusted for population or traffic exposure.",
    Africa: "Africa’s estimated traffic-death total rises overall, from about 150,000 in 1980 to about 446,000 in 2023. The Democratic Republic of the Congo had the largest country-level increase in Africa, rising from about 15,446 deaths in 1980 to about 79,073 in 2023 (+63,627). Botswana moved in the opposite direction: its estimate fell from about 638 in 1980 to 494 in 2023 (−144). These are total estimates, not rates adjusted for population or traffic exposure.",
    Asia: "Asia’s estimated total rose from about 569,000 deaths in 1980 to about 680,000 in 2023. It peaked around 785,000 in 2007, then declined. India had the largest country-level increase, rising by about 166,216 deaths; China had the largest decrease, falling by about 129,249.",
    Europe: "Europe’s estimated total fell from about 149,000 deaths in 1980 to about 45,000 in 2023. Russia had the largest country-level decrease, about 27,243 deaths. Andorra had the largest increase, but it was only about 2 deaths in the estimates, from roughly 7 to 9.",
    "North America": "North America’s estimated total was lower in 2023 than in 1980, falling from about 100,000 to 88,000. The total reached a low around 2013 before rising again. Haiti had the largest country-level increase, about 3,300 deaths, while the United States had the largest decrease, about 8,140.",
    "South America": "South America’s estimated total rose from about 61,000 deaths in 1980 to about 76,000 in 2023, despite fluctuations and a peak around 2012. Brazil had the largest country-level increase, about 5,419 deaths. Venezuela had the largest decrease, about 991.",
    Oceania: "Oceania’s estimated total fell from about 5,234 deaths in 1980 to about 3,936 in 2023, reaching a low around 2013 before rising somewhat. Papua New Guinea had the largest country-level increase, about 1,238 deaths. Australia had the largest decrease, about 2,319."
  };

  let rowsByCode = new Map();
  let countries = [];
  let visibleCountries = [];
  let years = [];
  let selectedRegion = "World";
  let selectedYear = 1980;
  let continentCompareEnabled = false;
  let comparisonRegion = "Asia";
  const continentNames = ["Africa", "Asia", "Europe", "North America", "South America", "Oceania"];
  let activeMode = null;
  let hoveredFeature = null;
  const compareCodes = [];
  const deselectedCodes = new Set();
  let color = d3.scaleSequentialSqrt(d3.interpolateBlues).domain([0, 1]);
  let legendScale = d3.scaleSqrt().domain([0, 1]).range([0, 420]);
  let mapLayer;
  let countryPaths;
  let globalSeries = [];

  try {
    const [rows, world] = await Promise.all([
      d3.csv(csvPath, d3.autoType),
      d3.json(geoPath)
    ]);
    if (!rows.length) throw new Error("The CSV has no data rows.");

    years = Object.keys(rows[0])
      .filter((key) => /^\d{4}$/.test(key))
      .map(Number)
      .sort(d3.ascending);
    rowsByCode = new Map(rows.map((row) => [String(row.geo).toLowerCase(), row]));
    countries = world.features.filter(
      (feature) => feature.properties.CONTINENT !== "Antarctica"
    );
    globalSeries = sumRowsByYear(rows, years);
    selectedYear = years[0];

    mapSvg.attr("viewBox", "0 0 900 590").attr("width", 900).attr("height", 590);
    yearSlider.attr("min", years[0]).attr("max", years[years.length - 1])
      .attr("value", selectedYear).property("value", selectedYear);
    yearOutput.text(selectedYear);

    const maxAllCountries = maxCountryDeaths(countries, rowsByCode, years);
    color.domain([0, maxAllCountries]);
    mapLayer = mapSvg.append("g").attr("class", "map-layer");
    makeLegend(maxAllCountries);

    drawGlobalTrend(globalSeries);
    updateMap();
    updateTrend();
    updateModeButtons();
    updateTrendHeading();

    regionSelect.on("change", () => {
      selectedRegion = regionSelect.property("value");
      continentCompareEnabled = false;
      compareCodes.length = 0;
      deselectedCodes.clear();
      activeMode = null;
      hoveredFeature = null;
      tooltip.style("display", "none");
      updateTrendHeading();
      updateContinentCompareControls();
      refreshColorScale();
      updateMap();
      updateTrend();
      updateTrendAnalysis();
      updateModeButtons();
      updateComparisonPanel();
    });

    continentCompareSelect.on("change", () => {
      comparisonRegion = continentCompareSelect.property("value");
      if (continentCompareEnabled) updateTrend();
      updateTrendAnalysis();
    });

    continentCompareButton.on("click", () => {
      continentCompareEnabled = !continentCompareEnabled;
      continentCompareButton
        .attr("aria-pressed", continentCompareEnabled ? "true" : "false")
        .text(continentCompareEnabled ? "Turn comparison off" : "Compare continents");
      updateTrend();
      updateTrendAnalysis();
    });

    yearSlider.on("input", () => {
      selectedYear = Number(yearSlider.property("value"));
      yearOutput.text(selectedYear);
      tooltip.style("display", "none");
      updateMap();
      updateSelectedTotal();
      updateComparisonPanel();
      updateTrend();
      updateTrendAnalysis();
    });

    compareButton.on("click", () => {
      if (activeMode === "compare") {
        activeMode = null;
        compareCodes.length = 0;
      } else {
        activeMode = "compare";
        compareCodes.length = 0;
      }
      updateModeButtons();
      updateMap();
      updateComparisonPanel();
    });

    deselectButton.on("click", () => {
      activeMode = activeMode === "deselect" ? null : "deselect";
      compareCodes.length = 0;
      updateModeButtons();
      refreshColorScale();
      updateMap();
      updateComparisonPanel();
    });

    resetButton.on("click", () => {
      activeMode = null;
      compareCodes.length = 0;
      deselectedCodes.clear();
      hoveredFeature = null;
      selectedYear = years[0];
      yearSlider.property("value", selectedYear);
      yearOutput.text(selectedYear);
      tooltip.style("display", "none");
      updateModeButtons();
      refreshColorScale();
      updateMap();
      updateSelectedTotal();
      updateComparisonPanel();
      updateTrend();
      updateTrendAnalysis();
    });
  } catch (error) {
    console.error(error);
    d3.select("#selected-total").text("Could not load data. Check the CSV path and internet connection.");
    d3.select("#trend-summary").text("Data could not be loaded.");
  }

  function countryCode(feature) {
    const p = feature.properties;
    const code = [p.ADM0_A3, p.ISO_A3, p.ISO_A3_EH]
      .find((value) => value && value !== "-99");
    return code ? String(code).toLowerCase() : null;
  }

  function rowFor(feature) {
    const code = countryCode(feature);
    return code ? rowsByCode.get(code) : undefined;
  }

  function valueFor(feature, year) {
    const row = rowFor(feature);
    if (!row) return null;
    const raw = row[String(year)];
    if (raw === null || raw === undefined || raw === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }

  function sumRowsByYear(rows, allYears) {
    return allYears.map((year) => {
      const values = rows.map((row) => row[String(year)])
        .filter((value) => value !== null && value !== undefined && value !== "")
        .map(Number)
        .filter(Number.isFinite);
      return { year, deaths: d3.sum(values), rowsWithData: values.length };
    });
  }

  function maxCountryDeaths(features, byCode, allYears) {
    return d3.max(features.flatMap((feature) => {
      const row = byCode.get(countryCode(feature));
      return row ? allYears.map((year) => Number(row[String(year)])).filter(Number.isFinite) : [];
    })) || 1;
  }

  function currentRegionCountries() {
    return selectedRegion === "World"
      ? countries
      : countries.filter((feature) => feature.properties.CONTINENT === selectedRegion);
  }

  function currentRegionSeries() {
    if (selectedRegion === "World") return globalSeries;
    return seriesForContinent(selectedRegion);
  }

  function seriesForContinent(continent) {
    const matchedRows = countries
      .filter((feature) => feature.properties.CONTINENT === continent)
      .map((feature) => rowFor(feature))
      .filter(Boolean);
    return sumRowsByYear(matchedRows, years);
  }

  function comparisonTrendText(continent) {
    const series = seriesForContinent(continent);
    if (!series.length) return `(no trend data available for ${continent})`;

    const first = series[0];
    const last = series[series.length - 1];
    const change = last.deaths - first.deaths;
    const direction = change > 0 ? "increased" : change < 0 ? "decreased" : "was unchanged";

    return `${continent}’s estimated traffic-death total ${direction} from ${d3.format(",.0f")(first.deaths)} in ${first.year} to ${d3.format(",.0f")(last.deaths)} in ${last.year}, a net change of ${d3.format("+,.0f")(change)} deaths.`;
  }

  function updateContinentCompareControls() {
    const canCompare = selectedRegion !== "World";
    continentCompareControls.attr("hidden", canCompare ? null : true);

    if (!canCompare) {
      continentCompareEnabled = false;
      continentCompareButton
        .attr("aria-pressed", "false")
        .text("Compare continents");
      return;
    }

    const availableContinents = continentNames.filter((name) => name !== selectedRegion);
    if (!availableContinents.includes(comparisonRegion)) {
      comparisonRegion = availableContinents[0];
    }

    continentCompareSelect.selectAll("option")
      .data(availableContinents, (name) => name)
      .join("option")
      .attr("value", (name) => name)
      .text((name) => name);

    continentCompareSelect.property("value", comparisonRegion);
    continentCompareButton
      .attr("aria-pressed", continentCompareEnabled ? "true" : "false")
      .text(continentCompareEnabled ? "Turn comparison off" : "Compare continents");
  }

  function countryName(feature) {
    return feature.properties.ADMIN || feature.properties.NAME || "Country";
  }

  function makeLegend(maxDeaths) {
    const defs = mapSvg.append("defs");
    const gradient = defs.append("linearGradient")
      .attr("id", "map-legend-gradient")
      .attr("x1", "0%").attr("x2", "100%").attr("y1", "0%").attr("y2", "0%");
    const legendWidth = 420;
    const legendX = (900 - legendWidth) / 2;
    const legendY = 545;

    legendScale = d3.scaleSqrt().domain([0, maxDeaths]).range([0, legendWidth]);

    gradient.selectAll("stop")
      .data(d3.range(0, 1.01, 0.1))
      .join("stop")
      .attr("offset", (t) => `${Math.sqrt(t) * 100}%`)
      .attr("stop-color", (t) => color(maxDeaths * t));

    mapSvg.append("text")
      .attr("class", "legend-title")
      .attr("x", 450).attr("y", legendY - 10)
      .attr("text-anchor", "middle").attr("font-size", 12).attr("font-weight", 600)
      .text("Estimated deaths per country");

    mapSvg.append("rect")
      .attr("x", legendX).attr("y", legendY)
      .attr("width", legendWidth).attr("height", 12)
      .attr("fill", "url(#map-legend-gradient)");

    mapSvg.append("g")
      .attr("class", "legend-axis")
      .attr("transform", `translate(${legendX},${legendY + 12})`)
      .call(d3.axisBottom(legendScale).ticks(5).tickFormat(d3.format("~s")));

    mapSvg.append("g")
      .attr("transform", "translate(355,575)")
      .call((g) => {

      });
  }

  function refreshColorScale() {
    const includedValues = currentRegionCountries()
      .filter((feature) => !deselectedCodes.has(countryCode(feature)))
      .flatMap((feature) => {
        const row = rowFor(feature);
        return row ? years.map((year) => Number(row[String(year)])).filter(Number.isFinite) : [];
      });

    const maxDeaths = d3.max(includedValues) || 1;
    color.domain([0, maxDeaths]);
    legendScale.domain([0, maxDeaths]);

    mapSvg.select("#map-legend-gradient").selectAll("stop")
      .attr("stop-color", (t) => color(maxDeaths * t));

    mapSvg.select("g.legend-axis")
      .call(d3.axisBottom(legendScale).ticks(5).tickFormat(d3.format("~s")));
  }

  function updateMap() {
    const features = currentRegionCountries();
    visibleCountries = features;
    const width = 900;
    const mapHeight = 475;
    const featureCollection = { type: "FeatureCollection", features };
    let projection;

    if (selectedRegion === "Europe") {
      // Keep the original Europe map's projection, center, scale, and clipping.
      projection = d3.geoMercator()
        .center([15, 53])
        .scale(480)
        .translate([width / 2, mapHeight / 2])
        .clipExtent([[0, 0], [width, mapHeight]]);
    } else if (selectedRegion === "Oceania") {
      // Rotate the Pacific across the center so Oceania is not pushed to an edge.
      projection = d3.geoNaturalEarth1()
        .rotate([-150, 0])
        .fitExtent([[12, 12], [width - 12, mapHeight - 12]], featureCollection);
    } else {
      projection = d3.geoNaturalEarth1()
        .fitExtent([[12, 12], [width - 12, mapHeight - 12]], featureCollection);
    }

    const path = d3.geoPath(projection);

    countryPaths = mapLayer.selectAll("path.country")
      .data(features, (feature) => countryCode(feature))
      .join("path")
      .attr("class", "country")
      .attr("d", path)
      .attr("stroke", "#526579")
      .attr("stroke-width", 0.65)
      .attr("vector-effect", "non-scaling-stroke")
      .on("pointerenter", function(event, feature) {
        hoveredFeature = feature;
        updateCountryStyles();
        showTooltip(event, feature);
      })
      .on("pointermove", function(event, feature) {
        showTooltip(event, feature);
      })
      .on("pointerleave", function() {
        hoveredFeature = null;
        tooltip.style("display", "none");
        updateCountryStyles();
      })
      .on("click", (event, feature) => handleCountryClick(feature));

    updateCountryStyles();
    const title = selectedRegion === "World" ? "World" : selectedRegion;
    d3.select("#map-title").text(`Traffic deaths in ${title}`);
    updateSelectedTotal();
  }

  function updateCountryStyles() {
    if (!countryPaths) return;

    countryPaths
      .attr("fill", (feature) => {
        const code = countryCode(feature);
        const value = valueFor(feature, selectedYear);
        if (value === null) return "#111827";
        if (deselectedCodes.has(code)) return "#aeb8c5";
        if (activeMode === "compare" && compareCodes.length === 2 && !compareCodes.includes(code)) return "#d8dee7";
        return color(value);
      })
      .attr("fill-opacity", (feature) =>
        activeMode === "compare" && compareCodes.length === 2 && !compareCodes.includes(countryCode(feature)) ? 0.42 : 1
      )
      .attr("stroke", (feature) => {
        const code = countryCode(feature);
        if (compareCodes.includes(code)) return "#dc2626";
        if (hoveredFeature === feature) return "#111827";
        return "#526579";
      })
      .attr("stroke-width", (feature) => {
        const code = countryCode(feature);
        if (compareCodes.includes(code)) return 2.6;
        if (hoveredFeature === feature) return 1.8;
        return 0.65;
      })
      .style("cursor", activeMode ? "crosshair" : "default");
  }

  function handleCountryClick(feature) {
    // Country clicks only act when a map interaction mode is enabled.
    // Country selection does not replace the regional trend chart.
    if (activeMode === null) return;

    const code = countryCode(feature);
    if (activeMode === "deselect") {
      if (deselectedCodes.has(code)) deselectedCodes.delete(code);
      else deselectedCodes.add(code);
      refreshColorScale();
    } else if (activeMode === "compare") {
      if (deselectedCodes.delete(code)) refreshColorScale();
      const index = compareCodes.indexOf(code);
      if (index >= 0) compareCodes.splice(index, 1);
      else if (compareCodes.length < 2) compareCodes.push(code);
    }

    updateCountryStyles();
    updateSelectedTotal();
    updateComparisonPanel();
  }

  function showTooltip(event, feature) {
    const value = valueFor(feature, selectedYear);
    const text = value === null
      ? `${countryName(feature)}\n${selectedYear}: no matching data in the CSV`
      : `${countryName(feature)}\n${selectedYear}: ${d3.format(",.0f")(value)} estimated deaths`;

    tooltip.text(text)
      .style("display", "block")
      .style("left", `${event.clientX + 12}px`)
      .style("top", `${event.clientY + 12}px`);
  }

  function updateSelectedTotal() {
    const formatDeaths = d3.format(",.0f");

    const total = currentRegionSeries().find((d) => d.year === selectedYear)?.deaths ?? 0;
    d3.select("#selected-total").text(`${formatDeaths(total)} estimated deaths · ${selectedYear}`);
  }

  function updateModeButtons() {
    compareButton
      .attr("aria-pressed", activeMode === "compare" ? "true" : "false")
      .text(activeMode === "compare" ? "Compare mode: on" : "Compare mode");

    deselectButton
      .attr("aria-pressed", activeMode === "deselect" ? "true" : "false")
      .text(activeMode === "deselect" ? "Deselect mode: on" : "Deselect mode");
  }

  function updateComparisonPanel() {
    if (activeMode === null && compareCodes.length === 0) {
      comparePanel.attr("hidden", true);
      comparisonChartWrap.attr("hidden", true);
      return;
    }

    comparePanel.attr("hidden", null);

    if (activeMode === "deselect") {
      comparisonChartWrap.attr("hidden", true);
      comparePanel.text("Deselect mode: click a country to gray it out. Click it again to restore it. The map’s color scale updates to the countries that remain.");
      return;
    }

    if (compareCodes.length === 0) {
      comparisonChartWrap.attr("hidden", true);
      comparePanel.text("Compare mode: click two countries on the map. Click an outlined country to remove it.");
      return;
    }

    const first = visibleCountries.find((feature) => countryCode(feature) === compareCodes[0]);
    const firstName = first ? countryName(first) : "First country";

    if (compareCodes.length === 1) {
      comparisonChartWrap.attr("hidden", true);
      comparePanel.text(`${firstName} selected. Click a second country to compare the estimates.`);
      return;
    }

    const second = visibleCountries.find((feature) => countryCode(feature) === compareCodes[1]);
    const secondName = second ? countryName(second) : "Second country";
    const firstValue = first ? valueFor(first, selectedYear) : null;
    const secondValue = second ? valueFor(second, selectedYear) : null;

    if (firstValue === null || secondValue === null) {
      comparisonChartWrap.attr("hidden", true);
      comparePanel.text(`${selectedYear}: one or both selected countries have no matching CSV data.`);
      return;
    }

    const difference = firstValue - secondValue;
    const format = d3.format(",.0f");

    comparePanel.text(
      `Comparison for ${selectedYear}\n${firstName}: ${format(firstValue)} estimated deaths\n${secondName}: ${format(secondValue)} estimated deaths\nDifference (${firstName} − ${secondName}): ${d3.format("+,.0f")(difference)}`
    );

    comparisonChartWrap.attr("hidden", null);
    drawComparisonChart(firstName, secondName, firstValue, secondValue);
  }

  function drawComparisonChart(firstName, secondName, firstValue, secondValue) {
    const width = 820;
    const height = 205;
    const margin = { top: 34, right: 90, bottom: 34, left: 170 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const difference = Math.abs(firstValue - secondValue);

    const data = [
      { name: firstName, value: firstValue, color: "#c45a00" },
      { name: secondName, value: secondValue, color: "#15528c" },
      { name: "Absolute difference", value: difference, color: "#b51f2a" }
    ];

    const max = d3.max(data, (d) => d.value) || 1;
    const x = d3.scaleLinear().domain([0, max * 1.12]).range([0, plotWidth]);
    const y = d3.scaleBand().domain(data.map((d) => d.name)).range([0, plotHeight]).padding(0.25);

    comparisonChart.attr("viewBox", `0 0 ${width} ${height}`).selectAll("*").remove();
    const plot = comparisonChart.append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    plot.append("g").attr("transform", `translate(0,${plotHeight})`)
      .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format("~s")));
    plot.append("g").call(d3.axisLeft(y).tickSize(0))
      .call((g) => g.select(".domain").remove());

    plot.selectAll("rect.bar").data(data).join("rect")
      .attr("class", "bar")
      .attr("x", 0)
      .attr("y", (d) => y(d.name))
      .attr("width", (d) => x(d.value))
      .attr("height", y.bandwidth())
      .attr("fill", (d) => d.color);

    plot.selectAll("text.bar-value").data(data).join("text")
      .attr("class", "bar-value")
      .attr("x", (d) => x(d.value) + 5)
      .attr("y", (d) => y(d.name) + y.bandwidth() / 2)
      .attr("dy", "0.35em")
      .attr("font-size", 11)
      .text((d) => d3.format(",.0f")(d.value));
  }

  function drawGlobalTrend(series) {
    drawLineChart(trendSvg, series);
  }

  function drawLineChart(svg, series) {
    const width = 900;
    const height = 390;
    const margin = { top: 22, right: 25, bottom: 55, left: 75 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;

    svg.attr("viewBox", `0 0 ${width} ${height}`).selectAll("*").remove();
    const plot = svg.append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);
    const x = d3.scaleLinear()
      .domain(d3.extent(series, (d) => d.year))
      .range([0, plotWidth]);
    const max = d3.max(series, (d) => d.deaths) || 1;
    const y = d3.scaleLinear()
      .domain([0, max * 1.08])
      .nice()
      .range([plotHeight, 0]);

    plot.append("g").attr("class", "grid")
      .call(d3.axisLeft(y).ticks(6).tickSize(-plotWidth).tickFormat(() => ""))
      .call((g) => g.select(".domain").remove());

    plot.append("g").attr("class", "axis")
      .attr("transform", `translate(0,${plotHeight})`)
      .call(d3.axisBottom(x).ticks(10).tickFormat(d3.format("d")));

    plot.append("text").attr("transform", "rotate(-90)")
      .attr("x", -plotHeight / 2)
      .attr("y", -52)
      .attr("text-anchor", "middle")
      .attr("fill", "#34495a")
      .attr("font-size", 12)
      .text("Estimated traffic deaths");

    plot.append("text").attr("x", plotWidth / 2).attr("y", plotHeight + 44)
      .attr("text-anchor", "middle")
      .attr("fill", "#34495a")
      .attr("font-size", 12)
      .text("Year");

    const line = d3.line()
      .x((d) => x(d.year))
      .y((d) => y(d.deaths));

    plot.append("path").datum(series)
      .attr("fill", "none")
      .attr("stroke", "#1769aa")
      .attr("stroke-width", 3)
      .attr("stroke-linejoin", "round")
      .attr("d", line);

    plot.selectAll("circle.point").data(series).join("circle")
      .attr("class", "point")
      .attr("cx", (d) => x(d.year))
      .attr("cy", (d) => y(d.deaths))
      .attr("r", 3)
      .attr("fill", "#1769aa")
      .on("pointerenter", (event, d) => {
        tooltip.text(`${d.year}\n${d3.format(",.0f")(d.deaths)} estimated deaths`)
          .style("display", "block")
          .style("left", `${event.clientX + 12}px`)
          .style("top", `${event.clientY + 12}px`);
      })
      .on("pointermove", (event) =>
        tooltip.style("left", `${event.clientX + 12}px`)
          .style("top", `${event.clientY + 12}px`)
      )
      .on("pointerleave", () => tooltip.style("display", "none"));
  }

  function updateTrend() {
    const series = currentRegionSeries();
    const regionName = selectedRegion === "World" ? "World" : selectedRegion;

    if (continentCompareEnabled && selectedRegion !== "World") {
      const comparisonSeries = seriesForContinent(comparisonRegion);
      d3.select("#trend-chart-title").text(`${regionName} compared with ${comparisonRegion}`);

      const primaryEnd = series[series.length - 1];
      const comparisonEnd = comparisonSeries[comparisonSeries.length - 1];
      const endDifference = primaryEnd.deaths - comparisonEnd.deaths;

      d3.select("#trend-summary").text(
        `${primaryEnd.year}: ${d3.format("+,.0f")(endDifference)} deaths (${regionName} − ${comparisonRegion})`
      );

      drawContinentComparison(trendSvg, series, comparisonSeries, regionName, comparisonRegion);
      return;
    }

    d3.select("#trend-chart-title").text(`Estimated traffic deaths: ${regionName}`);

    const first = series[0];
    const last = series[series.length - 1];
    const change = last.deaths - first.deaths;

    d3.select("#trend-summary").text(
      `${d3.format(",.0f")(first.deaths)} (${first.year}) → ${d3.format(",.0f")(last.deaths)} (${last.year}); ${d3.format("+,.0f")(change)}`
    );

    drawLineChart(trendSvg, series);
  }

  function updateTrendAnalysis() {
    const primaryHeading = selectedRegion === "World"
      ? "Worldwide analysis notes"
      : `Analysis notes — ${selectedRegion}`;
    const primaryNotes = analysisByRegion[selectedRegion] || "(insert text)";
    d3.select("#primary-analysis-heading").text(primaryHeading);
    d3.select("#primary-region-analysis").text(primaryNotes);

    const showComparisonNotes = continentCompareEnabled && selectedRegion !== "World";
    d3.select("#comparison-analysis-box").attr("hidden", showComparisonNotes ? null : true);
    if (showComparisonNotes) {
      d3.select("#analysis-heading").text(`Comparison trend — ${comparisonRegion}`);
      d3.select("#region-analysis").text(comparisonTrendText(comparisonRegion));
    }
  }

  function drawContinentComparison(svg, primarySeries, comparisonSeries, primaryName, comparisonName) {
    const width = 900;
    const height = 420;
    const margin = { top: 64, right: 30, bottom: 58, left: 82 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const primaryColor = "#1769aa";
    const comparisonColor = "#d97706";
    const differenceColor = "#dc2626";

    const differences = primarySeries.map((d, index) => ({
      year: d.year,
      deaths: d.deaths - comparisonSeries[index].deaths
    }));

    const minValue = Math.min(0, d3.min(differences, (d) => d.deaths) || 0);
    const maxValue = Math.max(
      d3.max(primarySeries, (d) => d.deaths) || 0,
      d3.max(comparisonSeries, (d) => d.deaths) || 0,
      d3.max(differences, (d) => d.deaths) || 0
    );

    const x = d3.scaleLinear()
      .domain(d3.extent(primarySeries, (d) => d.year))
      .range([0, plotWidth]);
    const y = d3.scaleLinear()
      .domain([minValue * 1.08, maxValue * 1.08])
      .nice()
      .range([plotHeight, 0]);

    svg.attr("viewBox", `0 0 ${width} ${height}`).selectAll("*").remove();
    const plot = svg.append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const legendItems = [
      { name: primaryName, color: primaryColor },
      { name: comparisonName, color: comparisonColor },
      { name: `Difference (${primaryName} − ${comparisonName})`, color: differenceColor }
    ];

    const legend = plot.append("g").attr("transform", "translate(0,-42)");
    legendItems.forEach((item, index) => {
      const group = legend.append("g")
        .attr("transform", `translate(${[0, 190, 410][index]},0)`);
      group.append("line")
        .attr("x1", 0).attr("x2", 22).attr("y1", 0).attr("y2", 0)
        .attr("stroke", item.color).attr("stroke-width", 3);
      group.append("text")
        .attr("x", 28).attr("y", 4).attr("font-size", 11)
        .attr("fill", "#34495a")
        .text(item.name);
    });

    // Gridlines only; the next axis draws the tick labels once.
    plot.append("g").attr("class", "grid")
      .call(d3.axisLeft(y).ticks(6).tickSize(-plotWidth).tickFormat(() => ""))
      .call((g) => g.select(".domain").remove());

    plot.append("g").attr("class", "axis")
      .call(d3.axisLeft(y).ticks(6).tickFormat(d3.format("~s")));

    plot.append("line")
      .attr("x1", 0).attr("x2", plotWidth)
      .attr("y1", y(0)).attr("y2", y(0))
      .attr("stroke", "#667788")
      .attr("stroke-dasharray", "4,3");

    plot.append("g").attr("class", "axis")
      .attr("transform", `translate(0,${plotHeight})`)
      .call(d3.axisBottom(x).ticks(10).tickFormat(d3.format("d")));

    plot.append("text").attr("transform", "rotate(-90)")
      .attr("x", -plotHeight / 2)
      .attr("y", -58)
      .attr("text-anchor", "middle")
      .attr("fill", "#34495a")
      .attr("font-size", 11)
      .text("Estimated deaths and difference");

    plot.append("text").attr("x", plotWidth / 2).attr("y", plotHeight + 46)
      .attr("text-anchor", "middle")
      .attr("fill", "#34495a")
      .attr("font-size", 12)
      .text("Year");

    const line = d3.line()
      .x((d) => x(d.year))
      .y((d) => y(d.deaths));

    plot.append("path").datum(primarySeries)
      .attr("fill", "none")
      .attr("stroke", primaryColor)
      .attr("stroke-width", 3)
      .attr("d", line);

    plot.append("path").datum(comparisonSeries)
      .attr("fill", "none")
      .attr("stroke", comparisonColor)
      .attr("stroke-width", 3)
      .attr("d", line);

    plot.append("path").datum(differences)
      .attr("fill", "none")
      .attr("stroke", differenceColor)
      .attr("stroke-width", 3)
      .attr("d", line);

    const overlay = svg.append("rect")
      .attr("x", margin.left)
      .attr("y", margin.top)
      .attr("width", plotWidth)
      .attr("height", plotHeight)
      .attr("fill", "transparent")
      .style("pointer-events", "all");

    overlay.on("pointermove", (event) => {
      const [svgX] = d3.pointer(event, svg.node());
      const mouseX = Math.max(0, Math.min(plotWidth, svgX - margin.left));
      const year = Math.round(x.invert(mouseX));
      const index = primarySeries.findIndex((d) => d.year === year);
      if (index < 0) return;

      const primary = primarySeries[index];
      const comparison = comparisonSeries[index];
      const difference = differences[index].deaths;

      tooltip.text(
        `${year}\n${primaryName}: ${d3.format(",.0f")(primary.deaths)}\n${comparisonName}: ${d3.format(",.0f")(comparison.deaths)}\nDifference (${primaryName} − ${comparisonName}): ${d3.format("+,.0f")(difference)}`
      )
        .style("display", "block")
        .style("left", `${event.clientX + 12}px`)
        .style("top", `${event.clientY + 12}px`);
    }).on("pointerleave", () => tooltip.style("display", "none"));
  }

  function updateTrendHeading() {
    const heading = selectedRegion === "World" ? "Worldwide trend" : `${selectedRegion} trend`;
    d3.select("#trend-heading").text(heading);
    updateTrendAnalysis();
  }
})();