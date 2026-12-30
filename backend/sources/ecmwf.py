import logging

from ecmwf.opendata import Client

from backend import config

log = logging.getLogger(__name__)

TIMEOUT = (10, 60)


def limit_waiting(session):
    send = session.request

    def request(method, url, **options):
        options["timeout"] = options.get("timeout") or TIMEOUT
        return send(method, url, **options)

    session.request = request


def make_client(source):
    client = Client(
        source=source,
        model=config.MODEL,
        resol=config.RESOLUTION,
        maximum_retries=2,
        retry_after=5,
    )
    limit_waiting(client.session)
    return client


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
