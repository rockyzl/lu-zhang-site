---
title: "SEM Defect Hunt · Why we zoomed out to measure a nanopillar"
description: "A blurry particle and a bright ring led us to two different ways of choosing the next image on a virtual scanning electron microscope."
date: "2026-12-17"
lang: "en"
status: "project note"
featured: true
tags: ["Microscopy", "Metrology", "Digital twins", "MicHack 3"]
---

We found the particle and still failed the task. In a practice run, our virtual microscope operator picked the right spot between two metal fingers. The image was too blurry to show the gaps on either side of the particle.

For [SEM Defect Hunt, challenge 3.2 at MicHack 3](https://virtual-sem-hackathon.bracara-photonics.com/guide?competition=sem-defect-hunt), we had to decide what image would support each of nine answers. On that particle we needed a closer look. On the nanopillars I wanted to do the same thing, until I saw what happened to the rim.

[Watch the 1:56 film and compare the profiles](/agent/sem-defect-hunt/)

## One bright ring, two possible causes

Look down on a tapered pillar and the sloping wall makes a ring. A wider ring can mean more taper. Defocus can also spread the intensity across more pixels. Two ways of measuring the same edge can agree and still pick the wrong boundary.

We backed off until many pillars fit in one frame. We aligned their centres and averaged the brightness at each distance from the centre. Repetition helped with noise. We still needed a way to account for focus.

![A grid of bright rings in a simulated top view of nanopillars.](/demos/sem-defect-hunt/pillars.png)

*SciencesLoop local simulation at 31,000×. The rings provide repeated measurements within one specimen. They do not count as independent test specimens.*

We generated reference pillars with known dimensions and compared the radial profile with a library of simulated profiles. In the [interactive replay](/agent/sem-defect-hunt/#pillar), try 10° and 15°. Watch the location of the peak and the shoulders of the curve. The four example curves keep the fitted radius and blur fixed so you can isolate the effect of changing the angle.

## Save the estimate before looking up the answer

For the specimen in the replay, we saved **12.6° from vertical** before checking the simulated geometry, **12.7°**. These values are rounded to one decimal place. This is one local check. In the official practice environment we received a verdict on the answer, which gave us much less information about the size of an error.

A harder test would hold out an entire range of focus settings. I would count how often the operator asks for a new scan, how often it stops without a number, and how far the reported angles miss. A method that quietly skips difficult specimens can look very precise.

The [public Python example](https://github.com/rockyzl/sem-defect-hunt#quick-start) shows a separate decision on a synthetic disk. It rejects a frame flagged for charging and waits for a clean view. The [crack and pillar examples](https://github.com/rockyzl/sem-defect-hunt/tree/submission#run-the-final-measurements) use a synthetic camera. The renderer and the estimator share some reference data, so these examples check the software. Testing the measurement on a physical microscope would require its own calibration.
