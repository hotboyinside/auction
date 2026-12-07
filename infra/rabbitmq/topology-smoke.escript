#!/usr/bin/env escript
-mode(compile).
-include_lib("amqp_client/include/amqp_client.hrl").

main([Phase]) ->
    {ok, _} = application:ensure_all_started(amqp_client),
    check(Phase).

check("publish") ->
    with_connection("auctions", fun(Connection) ->
        Channel = publisher(Connection),
        publish(Channel, <<"auction.orders">>, <<"lot.won">>, <<"restart-proof">>),
        publish(Channel, <<"auction.orders">>, <<"missing.route">>, <<"unroutable">>),
        receive
            {#'basic.return'{reply_code = 312, routing_key = <<"missing.route">>},
             #amqp_msg{payload = <<"unroutable">>}} ->
                ok
        after 4000 ->
            error(missing_mandatory_return)
        end
    end);
check("verify") ->
    with_connection("deals", fun(Connection) ->
        {ok, Channel} = amqp_connection:open_channel(Connection),
        expect_message(Channel, <<"auction.orders">>, <<"restart-proof">>),
        #'basic.get_empty'{} = amqp_channel:call(Channel, #'basic.get'{queue = <<"auction.orders">>})
    end),
    with_connection("auctions", fun(Connection) ->
        Channel = publisher(Connection),
        publish(Channel, <<"auction.email.otp">>, <<"otp.send">>, <<"bad-otp">>),
        publish(Channel, <<"auction.email.notifications">>, <<"notification.send">>, <<"notification">>),
        expect_denied(Connection, #'basic.get'{queue = <<"auction.orders">>}),
        expect_denied(Connection, #'exchange.declare'{exchange = <<"unauthorized">>})
    end),
    with_connection("deals", fun(Connection) ->
        Channel = publisher(Connection),
        publish(Channel, <<"auction.money">>, <<"payment.execute">>, <<"payment">>),
        publish(Channel, <<"auction.money">>, <<"payment.reconcile">>, <<"reconcile">>),
        expect_message(Channel, <<"auction.money.execute">>, <<"payment">>),
        expect_message(Channel, <<"auction.money.reconcile">>, <<"reconcile">>),
        expect_denied(Connection, #'basic.get'{queue = <<"auction.email.otp">>}),
        expect_denied(Connection, #'basic.publish'{exchange = <<"auction.email.otp">>, routing_key = <<"otp.send">>})
    end),
    with_connection("mail-worker", fun(Connection) ->
        {ok, Channel} = amqp_connection:open_channel(Connection),
        {#'basic.get_ok'{delivery_tag = Tag}, #amqp_msg{payload = <<"bad-otp">>}} =
            amqp_channel:call(Channel, #'basic.get'{queue = <<"auction.email.otp">>}),
        ok = amqp_channel:cast(Channel, #'basic.reject'{delivery_tag = Tag, requeue = false}),
        expect_message(Channel, <<"auction.email.notifications">>, <<"notification">>),
        expect_denied(Connection, #'basic.get'{queue = <<"auction.orders">>}),
        expect_denied(Connection, #'basic.publish'{exchange = <<"auction.email.otp">>, routing_key = <<"otp.send">>})
    end).

with_connection(User, Check) ->
    {ok, Params} = amqp_uri:parse("amqp://" ++ User ++ ":local-rabbit-" ++ User ++ "@127.0.0.1/auction"),
    {ok, Connection} = amqp_connection:start(Params),
    try
        Check(Connection)
    after
        amqp_connection:close(Connection)
    end.

publisher(Connection) ->
    {ok, Channel} = amqp_connection:open_channel(Connection),
    #'confirm.select_ok'{} = amqp_channel:call(Channel, #'confirm.select'{}),
    amqp_channel:register_return_handler(Channel, self()),
    Channel.

publish(Channel, Exchange, Route, Payload) ->
    ok = amqp_channel:cast(
        Channel,
        #'basic.publish'{exchange = Exchange, routing_key = Route, mandatory = true},
        #amqp_msg{props = #'P_basic'{delivery_mode = 2}, payload = Payload}
    ),
    true = amqp_channel:wait_for_confirms(Channel, {4, second}).

expect_message(Channel, Queue, Payload) ->
    {#'basic.get_ok'{delivery_tag = Tag}, #amqp_msg{payload = Payload}} =
        amqp_channel:call(Channel, #'basic.get'{queue = Queue}),
    ok = amqp_channel:cast(Channel, #'basic.ack'{delivery_tag = Tag}).

expect_denied(Connection, Method) ->
    {ok, Channel} = amqp_connection:open_channel(Connection),
    Monitor = monitor(process, Channel),
    case Method of
        #'basic.publish'{} ->
            amqp_channel:cast(Channel, Method, #amqp_msg{});
        _ ->
            catch amqp_channel:call(Channel, Method)
    end,
    receive
        {'DOWN', Monitor, process, Channel, {shutdown, {server_initiated_close, 403, _}}} ->
            ok;
        {'DOWN', Monitor, process, Channel, Reason} ->
            error({expected_access_refused, Reason})
    after 4000 ->
        error(expected_access_refused)
    end.
