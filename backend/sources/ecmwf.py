import logging

from ecmwf.opendata import Client

from backend import config

log = logging.getLogger(__name__)


def make_client(source):
    return Client(
        source=source,
        model=config.MODEL,
        resol=config.RESOLUTION,
        maximum_retries=3,
        retry_after=10,
    )


def build_request():
    return {
        "type": "fc",
        "levtype": "sfc",
        "step": list(config.STEPS),
        "param": list(config.PARAMS),
    }


def first_successful(action, sources):
    errors = []
    for source in sources:
        try:
            return action(source)
        except Exception as error:
            log.warning("Источник %s недоступен: %s", source, error)
            errors.append(f"{source}: {error}")
    raise RuntimeError("Ни один источник не ответил. " + "; ".join(errors))


def latest_run(sources=config.SOURCES, client_factory=make_client):
    return first_successful(
        lambda source: client_factory(source).latest(**build_request()), sources
    )


def download(run, target, sources=config.SOURCES, client_factory=make_client):
    target.parent.mkdir(parents=True, exist_ok=True)

    def action(source):
        target.unlink(missing_ok=True)
        client_factory(source).retrieve(
            date=run.strftime("%Y%m%d"),
            time=run.hour,
            target=str(target),
            **build_request(),
        )
        return target

    return first_successful(action, sources)
