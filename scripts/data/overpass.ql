[out:json][timeout:60][bbox:13.712,100.553,13.743,100.575];
(
  way["highway"];
  nwr["railway"~"^(station|platform|halt)$"];
  nwr["station"~"^(subway|light_rail)$"];
  nwr["public_transport"="platform"]["train"="yes"];
  nwr["public_transport"="platform"]["subway"="yes"];
  nwr["leisure"="park"];
);
out tags geom;
