# FitCheck3D - Day 1 Implementation

## Objective

Establish frontend testing infrastructure, code quality
controls and security regression testing.

## Development Environment

- Red Hat Enterprise Linux 10
- Node.js 22.13.1
- Vite 6.4.6
- ESLint 9.39.5
- Vitest 4.1.12
- V8 Coverage 4.1.12
- Git branch: front-end

## Implemented Features

- ESLint flat configuration
- React Hooks linting
- Vitest unit testing infrastructure
- V8 coverage reporting
- Body measurement utility tests
- BMI input validation
- Saved-look measurement validation
- Affiliate URL functional tests
- Affiliate URL security regression tests
- Geometry lint remediation

## Security Controls

| ID | Control |
|---|---|
| FC-SEC-001 | URL input type validation |
| FC-SEC-002 | Relative URL rejection |
| FC-SEC-003 | Embedded credential rejection |
| FC-SEC-004 | Hostname-based platform detection |
| FC-SEC-005 | Affiliate destination validation |
| FC-SEC-006 | Custom template URL validation |
| FC-SEC-007 | BMI input validation |
| FC-SEC-008 | Saved-look measurement validation |

## Security Baseline

Initial affiliate test execution:

- Total: 72
- Passed: 47
- Failed: 25

Following remediation, all 72 original affiliate tests
passed. The affiliate suite was expanded to 97 tests.

## Development Commands

    npm ci
    npm run dev
    npm test
    npm run test:watch
    npm run lint
    npm run test:coverage
    npm run build

## Checks on `front-end`

Every push to `front-end` runs the [Frontend checks workflow](../.github/workflows/frontend-checks.yml).
It uses Node.js 24 and installs dependencies from the lockfile before running ESLint, the full Vitest suite, and the production build.

To verify the Day 1 utility tests separately, run `npm test -- src/utils/bodyMath.test.js src/utils/affiliate.test.js`.
The sizing tests cover calculation and recommendation behavior with fixtures.
The planned physical fit benchmark compares one real dress in several sizes against try-ons on people with different proportions.
Generated geometry audit reports go to `reports/`, which Git ignores.

### Dependency audit

The npm audit flagged an HTML parser used by the test DOM. The testing dependency is now `jsdom` 28.1.0, with `parse5` 8.1.1 in the lockfile. [Parser advisory](https://github.com/advisories/GHSA-wp8c-jm64-5g84)

- Attacker view. A parser crash can interrupt a process that accepts untrusted HTML. This project's `jsdom` dependency provides the DOM for component tests.
- Defender view. `npm ls jsdom parse5` shows the resolved versions. `npm audit` checks them against published advisories.
- Governance view. The committed lockfile records the resolved dependency versions and the workflow records verification of each push. This finding falls under OWASP A03:2025 Software Supply Chain Failures. [OWASP A03:2025](https://top10.owasp.org/2025/A03_2025-Software_Supply_Chain_Failures/)

## Coverage Report

The HTML coverage report is generated at:

    coverage/index.html

## Known Limitations

- Texture generation is not covered by Day 1 unit tests.
- Affiliate storage and other utility branches need
  additional coverage.
- Browser-level 3D rendering has not been validated.
- External affiliate redirects are not verified.
- Three.js produces a non-blocking bundle-size warning.
- ESLint 9.39.5 has an end-of-support warning.
- BMI and estimated measurements are modelling inputs,
  not medical assessments or guaranteed garment sizing.

## Repository Policy

Development is performed on the front-end branch.
Changes must not be merged into main without approval.
